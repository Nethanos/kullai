"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAppEnv } from "@/env";
import {
  ObraInputSchema,
  aceitarConvite,
  atualizarObra,
  criarConvite,
  criarObra,
  regenerarCodigoVinculo,
  removerMembro,
  revogarConvite,
  setAprovacaoAutomatica,
  setStatusObra,
  type ObraInput,
} from "@/lib/db/obras";
import { TIPOS_EVENTO } from "@/lib/extraction/constants";
import { parseDecimalInput } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";

export type ObraActionState = { error: string | null; ok?: boolean };
export type ConviteActionState = { error: string | null; link: string | null };

const IdSchema = z.uuid();

function field(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

type ParsedObra = { ok: true; input: ObraInput } | { ok: false; error: string };

function parseObraForm(form: FormData): ParsedObra {
  const rawOrcamento = field(form, "orcamento_previsto");
  const orcamento = rawOrcamento === null ? null : parseDecimalInput(rawOrcamento);
  if (rawOrcamento !== null && orcamento === null) {
    return { ok: false, error: "Orçamento inválido. Use apenas números, ex.: 150000,00." };
  }
  const parsed = ObraInputSchema.safeParse({
    nome: field(form, "nome") ?? "",
    endereco: field(form, "endereco"),
    orcamento_previsto: orcamento,
    data_inicio: field(form, "data_inicio"),
    data_entrega_prevista: field(form, "data_entrega_prevista"),
  });
  return parsed.success
    ? { ok: true, input: parsed.data }
    : { ok: false, error: parsed.error.issues[0]?.message ?? "Revise os dados da obra." };
}

function revalidateObra(obraId: string): void {
  revalidatePath("/obras");
  revalidatePath(`/obras/${obraId}`, "layout");
}

const SEM_PERMISSAO = "Só o dono da obra pode fazer isso.";

export async function criarObraAction(_prev: ObraActionState, form: FormData): Promise<ObraActionState> {
  const { db } = await requireUser();
  const parsed = parseObraForm(form);
  if (!parsed.ok) return { error: parsed.error };

  const obraId = await criarObra(db, parsed.input);
  revalidatePath("/obras");
  redirect(`/obras/${obraId}/configuracoes`);
}

export async function atualizarObraAction(_prev: ObraActionState, form: FormData): Promise<ObraActionState> {
  const { db } = await requireUser();
  const obraId = IdSchema.safeParse(form.get("obraId"));
  if (!obraId.success) return { error: "Obra inválida." };
  const parsed = parseObraForm(form);
  if (!parsed.ok) return { error: parsed.error };

  const updated = await atualizarObra(db, obraId.data, parsed.input);
  revalidateObra(obraId.data);
  return updated ? { error: null, ok: true } : { error: SEM_PERMISSAO };
}

export async function salvarAprovacaoAutomaticaAction(_prev: ObraActionState, form: FormData): Promise<ObraActionState> {
  const { db } = await requireUser();
  const obraId = IdSchema.safeParse(form.get("obraId"));
  if (!obraId.success) return { error: "Obra inválida." };
  const tipos = z.array(z.enum(TIPOS_EVENTO)).safeParse(form.getAll("tipos"));
  if (!tipos.success) return { error: "Opção inválida. Atualize a página e tente de novo." };

  const updated = await setAprovacaoAutomatica(db, obraId.data, tipos.data);
  revalidateObra(obraId.data);
  return updated ? { error: null, ok: true } : { error: SEM_PERMISSAO };
}

export async function alterarStatusObraAction(obraId: string, status: "ativa" | "arquivada"): Promise<ObraActionState> {
  const { db } = await requireUser();
  const id = IdSchema.safeParse(obraId);
  if (!id.success) return { error: "Obra inválida." };
  const updated = await setStatusObra(db, id.data, status);
  revalidateObra(id.data);
  return updated ? { error: null, ok: true } : { error: SEM_PERMISSAO };
}

export async function regenerarCodigoAction(obraId: string): Promise<ObraActionState> {
  const { db } = await requireUser();
  const id = IdSchema.safeParse(obraId);
  if (!id.success) return { error: "Obra inválida." };
  try {
    await regenerarCodigoVinculo(db, id.data);
  } catch {
    return { error: SEM_PERMISSAO };
  }
  revalidateObra(id.data);
  return { error: null, ok: true };
}

export async function gerarConviteAction(_prev: ConviteActionState, form: FormData): Promise<ConviteActionState> {
  const { db } = await requireUser();
  const obraId = IdSchema.safeParse(form.get("obraId"));
  if (!obraId.success) return { error: "Obra inválida.", link: null };
  try {
    const token = await criarConvite(db, obraId.data);
    revalidateObra(obraId.data);
    return { error: null, link: `${getAppEnv().SITE_URL}/convite/${token}` };
  } catch {
    return { error: SEM_PERMISSAO, link: null };
  }
}

export async function revogarConviteAction(obraId: string, conviteId: string): Promise<ObraActionState> {
  const { db } = await requireUser();
  const ids = z.object({ obraId: IdSchema, conviteId: IdSchema }).safeParse({ obraId, conviteId });
  if (!ids.success) return { error: "Convite inválido." };
  const removed = await revogarConvite(db, ids.data.obraId, ids.data.conviteId);
  revalidateObra(ids.data.obraId);
  return removed ? { error: null, ok: true } : { error: SEM_PERMISSAO };
}

export async function removerMembroAction(obraId: string, userId: string): Promise<ObraActionState> {
  const { db } = await requireUser();
  const ids = z.object({ obraId: IdSchema, userId: IdSchema }).safeParse({ obraId, userId });
  if (!ids.success) return { error: "Membro inválido." };
  const removed = await removerMembro(db, ids.data.obraId, ids.data.userId);
  revalidateObra(ids.data.obraId);
  return removed ? { error: null, ok: true } : { error: SEM_PERMISSAO };
}

export async function sairDaObraAction(obraId: string): Promise<ObraActionState> {
  const { db, user } = await requireUser();
  const id = IdSchema.safeParse(obraId);
  if (!id.success) return { error: "Obra inválida." };
  const removed = await removerMembro(db, id.data, user.id);
  if (!removed) return { error: "O dono não pode sair da própria obra." };
  revalidatePath("/obras");
  redirect("/obras");
}

const MOTIVO_CONVITE = {
  convite_invalido: "Este convite não existe. Peça um novo link ao dono da obra.",
  convite_usado: "Este convite já foi usado por outra pessoa. Peça um novo link ao dono da obra.",
  convite_expirado: "Este convite expirou. Peça um novo link ao dono da obra.",
} as const;

export async function aceitarConviteAction(_prev: ObraActionState, form: FormData): Promise<ObraActionState> {
  const { db } = await requireUser();
  const token = field(form, "token");
  if (token === null) return { error: MOTIVO_CONVITE.convite_invalido };

  const result = await aceitarConvite(db, token);
  if (!result.ok) return { error: MOTIVO_CONVITE[result.motivo] };

  revalidatePath("/obras");
  redirect(`/obras/${result.obraId}`);
}
