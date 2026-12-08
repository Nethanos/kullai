import * as XLSX from "xlsx";
import { MAX_PLANILHA_BYTES } from "./google-sheets";

/**
 * Converte planilhas (.xlsx, .xls, .ods, .csv) em texto CSV por aba, em blocos de linhas,
 * para o extrator de lista de materiais. Roda só no servidor.
 */

export const MAX_LINHAS = 2000;
export const LINHAS_POR_BLOCO = 400;
const MAX_CARACTERES = 300_000;

export class PlanilhaError extends Error {
  constructor(
    readonly motivo: "grande_demais" | "vazia" | "ilegivel",
    message: string,
  ) {
    super(message);
    this.name = "PlanilhaError";
  }
}

export interface PlanilhaTexto {
  /** Blocos de até `LINHAS_POR_BLOCO` linhas, cada um com o nome da aba no cabeçalho. */
  blocos: string[];
  abas: number;
  linhas: number;
}

function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    // CSV exportado pelo Excel em português costuma vir em Windows-1252.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function lerWorkbook(bytes: Uint8Array, csv: boolean): XLSX.WorkBook {
  try {
    return csv
      ? XLSX.read(decodificarTexto(bytes), { type: "string", raw: true, sheetRows: MAX_LINHAS + 1 })
      : XLSX.read(bytes, { type: "array", dense: true, sheetRows: MAX_LINHAS + 1 });
  } catch (cause) {
    throw new PlanilhaError("ilegivel", `Não foi possível ler a planilha: ${cause instanceof Error ? cause.message : "formato inválido"}`);
  }
}

export function planilhaParaTexto(bytes: Uint8Array, opcoes: { csv: boolean }): PlanilhaTexto {
  if (bytes.byteLength > MAX_PLANILHA_BYTES) {
    throw new PlanilhaError("grande_demais", "Planilha acima de 10 MB.");
  }
  const workbook = lerWorkbook(bytes, opcoes.csv);

  const blocos: string[] = [];
  let linhas = 0;
  let caracteres = 0;
  let abas = 0;
  for (const nome of workbook.SheetNames) {
    const sheet = workbook.Sheets[nome];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { FS: ";", blankrows: false, strip: true, rawNumbers: true });
    const linhasAba = csv.split("\n").filter((linha) => linha.replace(/;/g, "").trim() !== "");
    if (linhasAba.length === 0) continue;
    abas += 1;
    linhas += linhasAba.length;
    if (linhas > MAX_LINHAS) {
      throw new PlanilhaError("grande_demais", `Planilha com mais de ${MAX_LINHAS} linhas preenchidas.`);
    }
    for (let inicio = 0; inicio < linhasAba.length; inicio += LINHAS_POR_BLOCO) {
      const bloco = `### Aba: ${nome}\n${linhasAba.slice(inicio, inicio + LINHAS_POR_BLOCO).join("\n")}`;
      caracteres += bloco.length;
      blocos.push(bloco);
    }
    if (caracteres > MAX_CARACTERES) {
      throw new PlanilhaError("grande_demais", "Planilha com conteúdo demais para importar de uma vez.");
    }
  }
  if (blocos.length === 0) throw new PlanilhaError("vazia", "A planilha está vazia.");
  return { blocos, abas, linhas };
}
