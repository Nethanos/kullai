import "server-only";
import { z } from "zod";
import type { AplicacaoLista, MaterialAtual } from "@/lib/materiais/diff";
import type { ItemPendentePrompt } from "@/lib/extraction/prompt";
import type { Db } from "./client";
import { dbFail } from "./eventos";

/**
 * Repositório de `materiais` e `gasto_materiais`. Mesmo padrão de `eventos.ts`:
 * interface usa o cliente do usuário (RLS); a ingestão usa a service role só para ler itens pendentes.
 */

const numeroOuNull = z.union([z.number(), z.string()]).nullable().transform((value) => (value === null ? null : Number(value)));

const MaterialRowSchema = z.object({
  id: z.string().min(1),
  obra_id: z.string().min(1),
  chave: z.string(),
  grupo: z.string().nullable(),
  descricao: z.string(),
  unidade: z.string().nullable(),
  quantidade: numeroOuNull,
  preco_unitario: numeroOuNull,
  valor_previsto: numeroOuNull,
  fornecedor: z.string().nullable(),
  comprado: z.boolean(),
  gasto_materiais: z.array(z.object({ evento_id: z.string() })),
});

export type MaterialRow = Omit<z.infer<typeof MaterialRowSchema>, "gasto_materiais"> & {
  /** Gastos aprovados ligados ao item. */
  gastoIds: string[];
};

const COLUMNS =
  "id, obra_id, chave, grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor, comprado, gasto_materiais(evento_id)";

const MAX_ITENS = 3000;

export async function listMateriais(db: Db, obraId: string): Promise<MaterialRow[]> {
  const { data, error } = await db
    .from("materiais")
    .select(COLUMNS)
    .eq("obra_id", obraId)
    .order("grupo", { ascending: true, nullsFirst: false })
    .order("descricao", { ascending: true })
    .limit(MAX_ITENS);
  if (error) dbFail("listMateriais", error);
  const rows: MaterialRow[] = [];
  for (const row of data) {
    const parsed = MaterialRowSchema.safeParse(row);
    if (!parsed.success) {
      console.error("[materiais] linha fora do contrato omitida", z.prettifyError(parsed.error));
      continue;
    }
    const { gasto_materiais, ...material } = parsed.data;
    rows.push({ ...material, gastoIds: gasto_materiais.map((link) => link.evento_id) });
  }
  return rows;
}

export function toMaterialAtual(material: MaterialRow): MaterialAtual {
  return {
    id: material.id,
    chave: material.chave,
    grupo: material.grupo,
    descricao: material.descricao,
    unidade: material.unidade,
    quantidade: material.quantidade,
    preco_unitario: material.preco_unitario,
    valor_previsto: material.valor_previsto,
    fornecedor: material.fornecedor,
    comprado: material.comprado,
    ligado_a_gasto: material.gastoIds.length > 0,
  };
}

/** Aplica as mudanças aceitas de uma proposta de lista e aprova o evento (RPC transacional). */
export async function aplicarListaMateriais(db: Db, eventoId: string, aplicacao: AplicacaoLista): Promise<boolean> {
  const { error } = await db.rpc("aplicar_lista_materiais", {
    p_evento: eventoId,
    p_novos: aplicacao.novos,
    p_alterados: aplicacao.alterados,
    p_remover: aplicacao.remover,
  });
  if (error) {
    if (error.message.includes("evento_indisponivel")) return false;
    dbFail("aplicarListaMateriais", error);
  }
  return true;
}

export async function setMaterialComprado(db: Db, obraId: string, id: string, comprado: boolean): Promise<boolean> {
  const { data, error } = await db
    .from("materiais")
    .update({ comprado })
    .eq("id", id)
    .eq("obra_id", obraId)
    .select("id");
  if (error) dbFail("setMaterialComprado", error);
  return data.length > 0;
}

/** Itens ainda não comprados, na ordem em que são numerados no prompt do classificador (service role). */
export async function listItensPendentesParaPrompt(
  db: Db,
  obraId: string,
  limite: number,
): Promise<Array<ItemPendentePrompt & { id: string }>> {
  const { data, error } = await db
    .from("materiais")
    .select("id, descricao, quantidade, unidade")
    .eq("obra_id", obraId)
    .eq("comprado", false)
    .order("grupo", { ascending: true, nullsFirst: false })
    .order("descricao", { ascending: true })
    .limit(limite);
  if (error) dbFail("listItensPendentesParaPrompt", error);
  return data.map((row) => ({
    id: row.id,
    descricao: row.descricao,
    quantidade: row.quantidade === null ? null : Number(row.quantidade),
    unidade: row.unidade,
  }));
}
