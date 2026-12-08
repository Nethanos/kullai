import "server-only";
import { z } from "zod";
import {
  DiarioSchema,
  GastoSchema,
  ListaMateriaisSchema,
  PendenciaSchema,
  TIPOS_MIDIA,
  type EventoExtraido,
  type Gasto,
  type TipoMidia,
} from "@/lib/extraction/schema";
import type { Db } from "./client";

/**
 * Repositório de `eventos_obra`. Recebe o cliente como parâmetro:
 *  - interface: cliente do usuário (`getUserDb`) → RLS limita às obras de que ele é membro;
 *  - ingestão: cliente service role (`getServiceDb`).
 * Toda consulta da interface também filtra por `obra_id` explicitamente.
 */

const STATUS = ["pendente_revisao", "aprovado", "descartado"] as const;

const BaseRowSchema = z.object({
  id: z.string().min(1),
  obra_id: z.string().min(1),
  created_at: z.string().min(1),
  whatsapp_message_id: z.string().min(1),
  remetente: z.string(),
  tipo_midia: z.enum(TIPOS_MIDIA),
  status: z.enum(STATUS),
  concluido: z.boolean(),
  texto_original_ou_transcricao: z.string(),
});

/** Linha de `eventos_obra` com `dados_extraidos` tipado conforme `tipo_evento`. */
export const EventoRowSchema = z.discriminatedUnion("tipo_evento", [
  BaseRowSchema.extend({ tipo_evento: z.literal("pendencia"), dados_extraidos: PendenciaSchema }),
  BaseRowSchema.extend({ tipo_evento: z.literal("gasto"), dados_extraidos: GastoSchema }),
  BaseRowSchema.extend({ tipo_evento: z.literal("diario"), dados_extraidos: DiarioSchema }),
  BaseRowSchema.extend({ tipo_evento: z.literal("lista_materiais"), dados_extraidos: ListaMateriaisSchema }),
]);

export type EventoRow = z.infer<typeof EventoRowSchema>;
export type PendenciaRow = Extract<EventoRow, { tipo_evento: "pendencia" }>;
export type GastoRow = Extract<EventoRow, { tipo_evento: "gasto" }>;
export type DiarioRow = Extract<EventoRow, { tipo_evento: "diario" }>;
export type ListaMateriaisRow = Extract<EventoRow, { tipo_evento: "lista_materiais" }>;

const COLUMNS =
  "id, obra_id, created_at, whatsapp_message_id, remetente, tipo_midia, tipo_evento, status, concluido, dados_extraidos, texto_original_ou_transcricao";

const LIST_LIMIT = 500;

/** Valida linhas vindas do banco; linhas fora do contrato são registradas e omitidas. */
export function parseEventoRows(rows: readonly unknown[]): EventoRow[] {
  const parsed: EventoRow[] = [];
  for (const row of rows) {
    const result = EventoRowSchema.safeParse(row);
    if (result.success) {
      parsed.push(result.data);
    } else {
      console.error("[eventos_obra] linha fora do contrato omitida", z.prettifyError(result.error));
    }
  }
  return parsed;
}

export function dbFail(operation: string, error: { message: string }): never {
  throw new Error(`[db] falha em ${operation}: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Ingestão (service role)
// ---------------------------------------------------------------------------

export async function existsByMessageId(db: Db, whatsappMessageId: string): Promise<boolean> {
  const { data, error } = await db
    .from("eventos_obra")
    .select("id")
    .eq("whatsapp_message_id", whatsappMessageId)
    .limit(1);
  if (error) dbFail("existsByMessageId", error);
  return data.length > 0;
}

export interface NovaMensagem {
  obraId: string;
  whatsappMessageId: string;
  remetente: string;
  tipoMidia: TipoMidia;
  /** Eventos da mensagem, na ordem da IA; cada um vira uma linha com `parte` = índice. */
  eventos: readonly EventoExtraido[];
  textoOriginalOuTranscricao: string;
}

/**
 * Insere os eventos de uma mensagem em `pendente_revisao`, num único INSERT (todos ou nenhum),
 * com `ON CONFLICT (whatsapp_message_id, parte) DO NOTHING`.
 * A aprovação automática (quando ligada na obra) acontece depois, evento a evento.
 */
export interface EventoInserido {
  id: string;
  evento: EventoExtraido;
}

/** Grava todos os eventos da mensagem num INSERT só. Devolve os inseridos agora (vazio se já existiam). */
export async function insertEventos(db: Db, mensagem: NovaMensagem): Promise<EventoInserido[]> {
  if (mensagem.eventos.length === 0) return [];
  const { data, error } = await db
    .from("eventos_obra")
    .upsert(
      mensagem.eventos.map((evento, parte) => ({
        obra_id: mensagem.obraId,
        whatsapp_message_id: mensagem.whatsappMessageId,
        parte,
        remetente: mensagem.remetente,
        tipo_midia: mensagem.tipoMidia,
        tipo_evento: evento.tipo_evento,
        status: "pendente_revisao",
        dados_extraidos: evento.dados,
        texto_original_ou_transcricao: mensagem.textoOriginalOuTranscricao,
      })),
      { onConflict: "whatsapp_message_id,parte", ignoreDuplicates: true },
    )
    .select("id, parte");
  if (error) dbFail("insertEventos", error);
  return data.flatMap(({ id, parte }) => {
    const evento = mensagem.eventos[parte];
    return evento ? [{ id, evento }] : [];
  });
}

// ---------------------------------------------------------------------------
// Leitura (interface)
// ---------------------------------------------------------------------------

export async function listPendentesRevisao(db: Db, obraId: string): Promise<EventoRow[]> {
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .eq("obra_id", obraId)
    .eq("status", "pendente_revisao")
    .order("created_at", { ascending: false })
    // Eventos da mesma mensagem têm o mesmo created_at: mantém a ordem em que a IA os devolveu.
    .order("parte", { ascending: true })
    .limit(LIST_LIMIT);
  if (error) dbFail("listPendentesRevisao", error);
  return parseEventoRows(data);
}

export async function listPendenciasAprovadas(db: Db, obraId: string): Promise<PendenciaRow[]> {
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .eq("obra_id", obraId)
    .eq("status", "aprovado")
    .eq("tipo_evento", "pendencia")
    .limit(LIST_LIMIT);
  if (error) dbFail("listPendenciasAprovadas", error);
  return parseEventoRows(data).filter((row): row is PendenciaRow => row.tipo_evento === "pendencia");
}

export async function listGastosAprovados(db: Db, obraId: string): Promise<GastoRow[]> {
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .eq("obra_id", obraId)
    .eq("status", "aprovado")
    .eq("tipo_evento", "gasto")
    .order("created_at", { ascending: false });
  if (error) dbFail("listGastosAprovados", error);
  return parseEventoRows(data).filter((row): row is GastoRow => row.tipo_evento === "gasto");
}

export async function listDiarioAprovado(db: Db, obraId: string): Promise<DiarioRow[]> {
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .eq("obra_id", obraId)
    .eq("status", "aprovado")
    .eq("tipo_evento", "diario")
    .order("created_at", { ascending: false });
  if (error) dbFail("listDiarioAprovado", error);
  return parseEventoRows(data).filter((row): row is DiarioRow => row.tipo_evento === "diario");
}

/** Eventos ativos (em revisão ou aprovados) de várias obras, para os resumos da lista de obras. */
export async function listEventosAtivos(db: Db, obraIds: readonly string[]): Promise<EventoRow[]> {
  if (obraIds.length === 0) return [];
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .in("obra_id", [...obraIds])
    .in("status", ["pendente_revisao", "aprovado"]);
  if (error) dbFail("listEventosAtivos", error);
  return parseEventoRows(data);
}

export async function getPendenteRevisao(db: Db, obraId: string, id: string): Promise<EventoRow | null> {
  const { data, error } = await db
    .from("eventos_obra")
    .select(COLUMNS)
    .eq("id", id)
    .eq("obra_id", obraId)
    .eq("status", "pendente_revisao")
    .limit(1);
  if (error) dbFail("getPendenteRevisao", error);
  return parseEventoRows(data)[0] ?? null;
}

// ---------------------------------------------------------------------------
// Mutações (interface)
// ---------------------------------------------------------------------------

/** Aprova um evento em revisão gravando os dados (possivelmente editados). */
export async function aprovarEvento(db: Db, obraId: string, id: string, evento: EventoExtraido): Promise<boolean> {
  const { data, error } = await db
    .from("eventos_obra")
    .update({ status: "aprovado", dados_extraidos: evento.dados })
    .eq("id", id)
    .eq("obra_id", obraId)
    .eq("status", "pendente_revisao")
    .eq("tipo_evento", evento.tipo_evento)
    .select("id");
  if (error) dbFail("aprovarEvento", error);
  return data.length > 0;
}

/**
 * Aprova um gasto com os dados revisados e liga os itens da lista que ele comprou (RPC transacional).
 * `false` se o evento já não está em revisão.
 */
export async function aprovarGasto(db: Db, id: string, dados: Gasto, itens: readonly string[]): Promise<boolean> {
  const { error } = await db.rpc("aprovar_gasto", { p_evento: id, p_dados: dados, p_itens: [...itens] });
  if (error) {
    if (error.message.includes("evento_indisponivel")) return false;
    dbFail("aprovarGasto", error);
  }
  return true;
}

export async function descartarEvento(db: Db, obraId: string, id: string): Promise<boolean> {
  const { data, error } = await db
    .from("eventos_obra")
    .update({ status: "descartado" })
    .eq("id", id)
    .eq("obra_id", obraId)
    .eq("status", "pendente_revisao")
    .select("id");
  if (error) dbFail("descartarEvento", error);
  return data.length > 0;
}

export async function setPendenciaConcluida(db: Db, obraId: string, id: string, concluido: boolean): Promise<boolean> {
  const { data, error } = await db
    .from("eventos_obra")
    .update({ concluido })
    .eq("id", id)
    .eq("obra_id", obraId)
    .eq("status", "aprovado")
    .eq("tipo_evento", "pendencia")
    .select("id");
  if (error) dbFail("setPendenciaConcluida", error);
  return data.length > 0;
}
