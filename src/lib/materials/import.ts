import "server-only";
import { extractListFromSpreadsheet } from "@/lib/extraction/materials-list";
import { getGemini } from "@/lib/extraction/gemini";
import type { MaterialsList } from "@/lib/extraction/schema";
import { spreadsheetToText } from "./spreadsheet";

export interface ImportedList {
  list: MaterialsList;
  /** Source line for `original_text`. */
  summary: string;
}

/**
 * Spreadsheet (bytes) → text per sheet → Gemini → normalized list.
 * `null` when the content is not a materials list. Throws `SpreadsheetError` for an unreadable/too
 * large file and `ExtractionError` for an AI failure.
 */
export async function importSpreadsheet({
  bytes,
  csv,
  fileName,
  now,
}: {
  bytes: Uint8Array;
  csv: boolean;
  fileName: string | null;
  now: Date;
}): Promise<ImportedList | null> {
  const text = spreadsheetToText(bytes, { csv });
  const { ai, model } = getGemini();
  const list = await extractListFromSpreadsheet({ ai, model, chunks: text.chunks, fileName, now });
  if (list === null) return null;
  const sheets = text.sheets === 1 ? "1 aba" : `${text.sheets} abas`;
  const items = list.items.length === 1 ? "1 item" : `${list.items.length} itens`;
  return { list, summary: `Planilha: ${fileName ?? "sem nome"} (${sheets}, ${items})` };
}
