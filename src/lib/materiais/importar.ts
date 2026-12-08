import "server-only";
import { extractListaDePlanilha } from "@/lib/extraction/lista";
import { getGemini } from "@/lib/extraction/gemini";
import type { ListaMateriais } from "@/lib/extraction/schema";
import { planilhaParaTexto } from "./planilha";

export interface ListaImportada {
  lista: ListaMateriais;
  /** Linha de origem para `texto_original_ou_transcricao`. */
  resumo: string;
}

/**
 * Planilha (bytes) → texto por aba → Gemini → lista normalizada.
 * `null` quando o conteúdo não é uma lista de materiais. Lança `PlanilhaError` para arquivo
 * ilegível/grande demais e `ExtractionError` para falha da IA.
 */
export async function importarPlanilha({
  bytes,
  csv,
  nomeArquivo,
  now,
}: {
  bytes: Uint8Array;
  csv: boolean;
  nomeArquivo: string | null;
  now: Date;
}): Promise<ListaImportada | null> {
  const texto = planilhaParaTexto(bytes, { csv });
  const { ai, model } = getGemini();
  const lista = await extractListaDePlanilha({ ai, model, blocos: texto.blocos, nomeArquivo, now });
  if (lista === null) return null;
  const abas = texto.abas === 1 ? "1 aba" : `${texto.abas} abas`;
  const itens = lista.itens.length === 1 ? "1 item" : `${lista.itens.length} itens`;
  return { lista, resumo: `Planilha: ${nomeArquivo ?? "sem nome"} (${abas}, ${itens})` };
}
