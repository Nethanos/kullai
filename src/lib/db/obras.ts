import "server-only";
import { z } from "zod";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { TIPOS_EVENTO, type TipoEventoAcionavel } from "@/lib/extraction/constants";
import type { Db } from "./client";
import { dbFail } from "./eventos";

export const STATUS_OBRA = ["ativa", "arquivada"] as const;
export const PAPEIS = ["dono", "membro"] as const;
export type StatusObra = (typeof STATUS_OBRA)[number];
export type Papel = (typeof PAPEIS)[number];

const OBRA_COLUMNS =
  "id, created_at, created_by, nome, endereco, orcamento_previsto, data_inicio, data_entrega_prevista, status, whatsapp_group_jid, codigo_vinculo, aprovacao_automatica";

export const ObraRowSchema = z.object({
  id: z.string().min(1),
  created_at: z.string(),
  created_by: z.string().nullable(),
  nome: z.string(),
  endereco: z.string().nullable(),
  orcamento_previsto: z.coerce.number().nullable(),
  data_inicio: z.string().nullable(),
  data_entrega_prevista: z.string().nullable(),
  status: z.enum(STATUS_OBRA),
  whatsapp_group_jid: z.string().nullable(),
  codigo_vinculo: z.string().nullable(),
  aprovacao_automatica: z.array(z.enum(TIPOS_EVENTO)),
});

export type ObraRow = z.infer<typeof ObraRowSchema>;
export type ObraComPapel = ObraRow & { papel: Papel };

const MembershipSchema = z.object({
  papel: z.enum(PAPEIS),
  obras: ObraRowSchema,
});

function parseMembership(row: unknown): ObraComPapel | null {
  const parsed = MembershipSchema.safeParse(row);
  if (!parsed.success) {
    console.error("[obras] linha fora do contrato omitida", z.prettifyError(parsed.error));
    return null;
  }
  return { ...parsed.data.obras, papel: parsed.data.papel };
}

// ---------------------------------------------------------------------------
// Leitura (interface; RLS restringe às obras do usuário)
// ---------------------------------------------------------------------------

export async function listMinhasObras(db: Db, userId: string): Promise<ObraComPapel[]> {
  const { data, error } = await db
    .from("obra_membros")
    .select(`papel, obras (${OBRA_COLUMNS})`)
    .eq("user_id", userId);
  if (error) dbFail("listMinhasObras", error);
  return data
    .map(parseMembership)
    .filter((obra): obra is ObraComPapel => obra !== null)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Obra + papel do usuário, ou `null` se ela não existir ou ele não for membro. */
export async function getObraDoUsuario(db: Db, obraId: string, userId: string): Promise<ObraComPapel | null> {
  const { data, error } = await db
    .from("obra_membros")
    .select(`papel, obras (${OBRA_COLUMNS})`)
    .eq("obra_id", obraId)
    .eq("user_id", userId)
    .limit(1);
  if (error) dbFail("getObraDoUsuario", error);
  const first = data[0];
  return first === undefined ? null : parseMembership(first);
}

const MembroSchema = z.object({
  user_id: z.string(),
  papel: z.enum(PAPEIS),
  created_at: z.string(),
  profiles: z.object({ email: z.string(), nome: z.string().nullable() }).nullable(),
});

export interface Membro {
  userId: string;
  papel: Papel;
  email: string;
  nome: string | null;
  desde: string;
}

export async function listMembros(db: Db, obraId: string): Promise<Membro[]> {
  const { data, error } = await db
    .from("obra_membros")
    .select("user_id, papel, created_at, profiles (email, nome)")
    .eq("obra_id", obraId)
    .order("created_at", { ascending: true });
  if (error) dbFail("listMembros", error);
  const membros: Membro[] = [];
  for (const row of data) {
    const parsed = MembroSchema.safeParse(row);
    if (!parsed.success) continue;
    membros.push({
      userId: parsed.data.user_id,
      papel: parsed.data.papel,
      email: parsed.data.profiles?.email ?? "",
      nome: parsed.data.profiles?.nome ?? null,
      desde: parsed.data.created_at,
    });
  }
  return membros;
}

export interface ConvitePendente {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export async function listConvitesPendentes(db: Db, obraId: string): Promise<ConvitePendente[]> {
  const { data, error } = await db
    .from("obra_convites")
    .select("id, created_at, expires_at")
    .eq("obra_id", obraId)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) dbFail("listConvitesPendentes", error);
  return data.map((row) => ({ id: row.id, createdAt: row.created_at, expiresAt: row.expires_at }));
}

// ---------------------------------------------------------------------------
// Mutações (interface)
// ---------------------------------------------------------------------------

export const ObraInputSchema = z
  .object({
    nome: z.string().trim().min(1, "Informe o nome da obra").max(120, "Nome muito longo"),
    endereco: z.string().trim().max(240, "Endereço muito longo").nullable(),
    orcamento_previsto: z.number().finite().nonnegative("Orçamento não pode ser negativo").nullable(),
    data_inicio: z.iso.date().nullable(),
    data_entrega_prevista: z.iso.date().nullable(),
  })
  .refine(
    (obra) => !obra.data_inicio || !obra.data_entrega_prevista || obra.data_entrega_prevista >= obra.data_inicio,
    { message: "A entrega prevista deve ser depois do início", path: ["data_entrega_prevista"] },
  );

export type ObraInput = z.infer<typeof ObraInputSchema>;

export async function criarObra(db: Db, input: ObraInput): Promise<string> {
  const { data, error } = await db.from("obras").insert(input).select("id").single();
  if (error) dbFail("criarObra", error);
  return data.id;
}

export async function atualizarObra(db: Db, obraId: string, input: ObraInput): Promise<boolean> {
  const { data, error } = await db.from("obras").update(input).eq("id", obraId).select("id");
  if (error) dbFail("atualizarObra", error);
  return data.length > 0;
}

export async function setStatusObra(db: Db, obraId: string, status: StatusObra): Promise<boolean> {
  const { data, error } = await db.from("obras").update({ status }).eq("id", obraId).select("id");
  if (error) dbFail("setStatusObra", error);
  return data.length > 0;
}

/** Tipos aprovados sem passar pela Triagem. Só o dono (policy `obras_update`). */
export async function setAprovacaoAutomatica(
  db: Db,
  obraId: string,
  tipos: readonly TipoEventoAcionavel[],
): Promise<boolean> {
  const { data, error } = await db
    .from("obras")
    .update({ aprovacao_automatica: [...new Set(tipos)] })
    .eq("id", obraId)
    .select("id");
  if (error) dbFail("setAprovacaoAutomatica", error);
  return data.length > 0;
}

/** Leitura pela ingestão (service role). Valor fora do contrato conta como nenhum tipo. */
export async function getAprovacaoAutomatica(db: Db, obraId: string): Promise<ReadonlySet<TipoEventoAcionavel>> {
  const { data, error } = await db.from("obras").select("aprovacao_automatica").eq("id", obraId).limit(1);
  if (error) dbFail("getAprovacaoAutomatica", error);
  const parsed = z.array(z.enum(TIPOS_EVENTO)).safeParse(data[0]?.aprovacao_automatica);
  return new Set(parsed.success ? parsed.data : []);
}

/** Desvincula o grupo atual (se houver) e gera um novo código. Só o dono. */
export async function regenerarCodigoVinculo(db: Db, obraId: string): Promise<string> {
  const { data, error } = await db.rpc("regenerar_codigo_vinculo", { p_obra: obraId });
  if (error) dbFail("regenerarCodigoVinculo", error);
  return data;
}

export async function removerMembro(db: Db, obraId: string, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("obra_membros")
    .delete()
    .eq("obra_id", obraId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) dbFail("removerMembro", error);
  return data.length > 0;
}

/** Cria convite de uso único. Retorna o token em claro (só existe neste momento). */
export async function criarConvite(db: Db, obraId: string): Promise<string> {
  const token = randomToken();
  const { error } = await db.from("obra_convites").insert({ obra_id: obraId, token_hash: sha256Hex(token) });
  if (error) dbFail("criarConvite", error);
  return token;
}

export async function revogarConvite(db: Db, obraId: string, conviteId: string): Promise<boolean> {
  const { data, error } = await db
    .from("obra_convites")
    .delete()
    .eq("obra_id", obraId)
    .eq("id", conviteId)
    .select("id");
  if (error) dbFail("revogarConvite", error);
  return data.length > 0;
}

export type AceiteConvite =
  | { ok: true; obraId: string }
  | { ok: false; motivo: "convite_invalido" | "convite_usado" | "convite_expirado" };

export async function aceitarConvite(db: Db, token: string): Promise<AceiteConvite> {
  const { data, error } = await db.rpc("aceitar_convite", { p_token: token });
  if (error) {
    for (const motivo of ["convite_invalido", "convite_usado", "convite_expirado"] as const) {
      if (error.message.includes(motivo)) return { ok: false, motivo };
    }
    dbFail("aceitarConvite", error);
  }
  return { ok: true, obraId: data };
}

// ---------------------------------------------------------------------------
// Ingestão (service role)
// ---------------------------------------------------------------------------

export async function findObraByGroup(
  db: Db,
  groupJid: string,
): Promise<{ id: string; status: StatusObra } | null> {
  const { data, error } = await db
    .from("obras")
    .select("id, status")
    .eq("whatsapp_group_jid", groupJid)
    .limit(1);
  if (error) dbFail("findObraByGroup", error);
  const parsed = z.object({ id: z.string(), status: z.enum(STATUS_OBRA) }).safeParse(data[0]);
  return parsed.success ? parsed.data : null;
}

/** Vincula o grupo à obra ativa dona do código (se o código existir e a obra ainda não tiver grupo). */
export async function linkGroupByCode(db: Db, codigo: string, groupJid: string): Promise<string | null> {
  const { data, error } = await db
    .from("obras")
    .update({ whatsapp_group_jid: groupJid, codigo_vinculo: null })
    .eq("codigo_vinculo", codigo)
    .is("whatsapp_group_jid", null)
    .eq("status", "ativa")
    .select("id");
  if (error) {
    // 23505: o grupo já está vinculado a outra obra (corrida entre duas mensagens).
    if (error.code === "23505") return null;
    dbFail("linkGroupByCode", error);
  }
  return data[0]?.id ?? null;
}

export async function obraExists(db: Db, obraId: string): Promise<boolean> {
  const { data, error } = await db.from("obras").select("id").eq("id", obraId).limit(1);
  if (error) dbFail("obraExists", error);
  return data.length > 0;
}
