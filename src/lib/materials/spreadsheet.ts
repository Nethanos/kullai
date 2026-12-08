import * as XLSX from "xlsx";
import { MAX_SPREADSHEET_BYTES } from "./google-sheets";

/**
 * Converts spreadsheets (.xlsx, .xls, .ods, .csv) into CSV text per sheet, in chunks of rows,
 * for the materials list extractor. Runs only on the server.
 */

export const MAX_ROWS = 2000;
export const ROWS_PER_CHUNK = 400;
const MAX_CHARS = 300_000;

export class SpreadsheetError extends Error {
  constructor(
    readonly reason: "too_large" | "empty" | "unreadable",
    message: string,
  ) {
    super(message);
    this.name = "SpreadsheetError";
  }
}

export interface SpreadsheetText {
  /** Chunks of up to `ROWS_PER_CHUNK` rows, each with the sheet name in the header. */
  chunks: string[];
  sheets: number;
  rows: number;
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    // CSV exported by Excel in Portuguese usually comes in Windows-1252.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function readWorkbook(bytes: Uint8Array, csv: boolean): XLSX.WorkBook {
  try {
    return csv
      ? XLSX.read(decodeText(bytes), { type: "string", raw: true, sheetRows: MAX_ROWS + 1 })
      : XLSX.read(bytes, { type: "array", dense: true, sheetRows: MAX_ROWS + 1 });
  } catch (cause) {
    throw new SpreadsheetError("unreadable", `Não foi possível ler a planilha: ${cause instanceof Error ? cause.message : "formato inválido"}`);
  }
}

export function spreadsheetToText(bytes: Uint8Array, options: { csv: boolean }): SpreadsheetText {
  if (bytes.byteLength > MAX_SPREADSHEET_BYTES) {
    throw new SpreadsheetError("too_large", "Planilha acima de 10 MB.");
  }
  const workbook = readWorkbook(bytes, options.csv);

  const chunks: string[] = [];
  let rows = 0;
  let chars = 0;
  let sheets = 0;
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { FS: ";", blankrows: false, strip: true, rawNumbers: true });
    const sheetRows = csv.split("\n").filter((row) => row.replace(/;/g, "").trim() !== "");
    if (sheetRows.length === 0) continue;
    sheets += 1;
    rows += sheetRows.length;
    if (rows > MAX_ROWS) {
      throw new SpreadsheetError("too_large", `Planilha com mais de ${MAX_ROWS} linhas preenchidas.`);
    }
    for (let start = 0; start < sheetRows.length; start += ROWS_PER_CHUNK) {
      const chunk = `### Aba: ${name}\n${sheetRows.slice(start, start + ROWS_PER_CHUNK).join("\n")}`;
      chars += chunk.length;
      chunks.push(chunk);
    }
    if (chars > MAX_CHARS) {
      throw new SpreadsheetError("too_large", "Planilha com conteúdo demais para importar de uma vez.");
    }
  }
  if (chunks.length === 0) throw new SpreadsheetError("empty", "A planilha está vazia.");
  return { chunks, sheets, rows };
}
