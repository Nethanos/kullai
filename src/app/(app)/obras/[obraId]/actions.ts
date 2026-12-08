"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  aprovarEvento,
  aprovarGasto,
  descartarEvento,
  getPendenteRevisao,
  setPendenciaConcluida,
  type EventoRow,
} from "@/lib/db/eventos";
import { aplicarListaMateriais, listMateriais, toMaterialAtual } from "@/lib/db/materiais";
import { aplicacaoSelecionada, diffLista } from "@/lib/materiais/diff";
import { DiarioSchema, GastoSchema, PendenciaSchema, type EventoExtraido } from "@/lib/extraction/schema";
import { parseDecimalInput } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";

export type ActionState = { error: string | null };

const IdSchema = z.uuid();

const FIELD_LABELS: Record<string, string> = {
  titulo: "Título",
  responsavel: "Responsável",
  prazo_data: "Prazo",
  etapa_afetada: "Etapa travada",
  descricao: "Descrição",
  valor_total: "Valor",
  categoria: "Categoria",
  fornecedor_ou_recebedor: "Fornecedor",
  data_pagamento: "Data do pagamento",
  ambiente: "Ambiente",
  avanco_realizado: "Avanço",
  equipe_presente: "Equipe",
};

function field(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  const key = typeof issue?.path[0] === "string" ? issue.path[0] : "";
  const label = FIELD_LABELS[key] ?? "um dos campos";
  return `Revise ${label}: valor ausente ou inválido.`;
}

type EventoEditavel = Exclude<EventoExtraido, { tipo_evento: "lista_materiais" }>;
type BuildResult = { ok: true; evento: EventoEditavel } | { ok: false; error: string };

/** Ids (uuid) de um campo repetido do formulário, sem duplicatas. */
function uuidsDoForm(form: FormData, key: string): string[] {
  const valores = form.getAll(key).filter((value): value is string => typeof value === "string");
  return [...new Set(valores.filter((value) => IdSchema.safeParse(value).success))];
}

/** Monta os dados editados a partir do formulário. O tipo vem do banco, nunca do cliente. */
function buildEditedEvento(atual: Exclude<EventoRow, { tipo_evento: "lista_materiais" }>, form: FormData): BuildResult {
  switch (atual.tipo_evento) {
    case "pendencia": {
      const travaEtapa = form.get("trava_etapa") === "on";
      const parsed = PendenciaSchema.safeParse({
        titulo: field(form, "titulo"),
        responsavel: field(form, "responsavel") ?? "Não definido",
        prazo_data: field(form, "prazo_data"),
        trava_etapa: travaEtapa,
        etapa_afetada: travaEtapa ? field(form, "etapa_afetada") : null,
      });
      return parsed.success
        ? { ok: true, evento: { tipo_evento: "pendencia", dados: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
    case "gasto": {
      const rawValor = field(form, "valor_total");
      const parsed = GastoSchema.safeParse({
        descricao: field(form, "descricao"),
        valor_total: rawValor === null ? null : parseDecimalInput(rawValor),
        categoria: field(form, "categoria"),
        fornecedor_ou_recebedor: field(form, "fornecedor_ou_recebedor"),
        data_pagamento: field(form, "data_pagamento"),
        itens_sugeridos: uuidsDoForm(form, "itens"),
      });
      return parsed.success
        ? { ok: true, evento: { tipo_evento: "gasto", dados: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
    case "diario": {
      const parsed = DiarioSchema.safeParse({
        ambiente: field(form, "ambiente"),
        avanco_realizado: field(form, "avanco_realizado"),
        equipe_presente: field(form, "equipe_presente"),
      });
      return parsed.success
        ? { ok: true, evento: { tipo_evento: "diario", dados: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
  }
}

function revalidateObra(obraId: string): void {
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/obras");
}

const JA_REVISADO = "Este evento já foi revisado. Atualize a lista.";

function parseIds(form: FormData): { obraId: string; id: string } | null {
  const parsed = z.object({ obraId: IdSchema, id: IdSchema }).safeParse({ obraId: form.get("obraId"), id: form.get("id") });
  return parsed.success ? parsed.data : null;
}

export async function aprovarEventoAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = parseIds(form);
  if (ids === null) return { error: "Evento inválido." };

  // RLS: só retorna o evento se o usuário for membro da obra.
  const atual = await getPendenteRevisao(db, ids.obraId, ids.id);
  if (atual === null) {
    revalidateObra(ids.obraId);
    return { error: JA_REVISADO };
  }

  if (atual.tipo_evento === "lista_materiais") {
    // O diff é recalculado aqui contra a lista atual; do cliente vêm só as mudanças aceitas.
    const materiais = await listMateriais(db, ids.obraId);
    const diff = diffLista(materiais.map(toMaterialAtual), atual.dados_extraidos.itens);
    const aceitas = new Set(form.getAll("aceitar").filter((value): value is string => typeof value === "string"));
    const updated = await aplicarListaMateriais(db, ids.id, aplicacaoSelecionada(diff, aceitas));
    revalidateObra(ids.obraId);
    return { error: updated ? null : JA_REVISADO };
  }

  const built = buildEditedEvento(atual, form);
  if (!built.ok) return { error: built.error };

  if (built.evento.tipo_evento === "gasto") {
    // Só itens da própria obra (a policy de gasto_materiais também barra os demais).
    const daObra = new Set((await listMateriais(db, ids.obraId)).map((material) => material.id));
    const itens = built.evento.dados.itens_sugeridos.filter((id) => daObra.has(id));
    const updated = await aprovarGasto(db, ids.id, { ...built.evento.dados, itens_sugeridos: itens }, itens);
    revalidateObra(ids.obraId);
    return { error: updated ? null : JA_REVISADO };
  }

  const updated = await aprovarEvento(db, ids.obraId, ids.id, built.evento);
  revalidateObra(ids.obraId);
  return { error: updated ? null : JA_REVISADO };
}

export async function descartarEventoAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = parseIds(form);
  if (ids === null) return { error: "Evento inválido." };

  const updated = await descartarEvento(db, ids.obraId, ids.id);
  revalidateObra(ids.obraId);
  return { error: updated ? null : JA_REVISADO };
}

export async function alternarConcluidoAction(obraId: string, id: string, concluido: boolean): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = z.object({ obraId: IdSchema, id: IdSchema }).safeParse({ obraId, id });
  if (!ids.success) return { error: "Pendência inválida." };

  const updated = await setPendenciaConcluida(db, ids.data.obraId, ids.data.id, concluido);
  revalidatePath(`/obras/${ids.data.obraId}/gargalos`);
  return { error: updated ? null : "Pendência não encontrada." };
}
