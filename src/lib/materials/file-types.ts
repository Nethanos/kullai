/**
 * Document types accepted by ingestion. No dependencies: used by the webhook parser,
 * the pipeline and the upload.
 *
 * - PDF goes inline to Gemini (classifier).
 * - Spreadsheets are converted to text on the server and go to the materials list extractor.
 * - Word (.docx) is converted to text on the server and goes to the classifier as text.
 */

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const SPREADSHEET_MIME_BY_EXTENSION = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
} as const;

const SPREADSHEET_MIMES: ReadonlySet<string> = new Set([
  ...Object.values(SPREADSHEET_MIME_BY_EXTENSION),
  "application/csv",
  "text/comma-separated-values",
]);

/** Generic mimetypes WhatsApp sometimes sends files with: decide by the extension. */
const GENERIC_MIMES: ReadonlySet<string> = new Set(["", "application/octet-stream", "text/plain", "application/zip"]);

export function baseMime(mimeType: string | null): string {
  return mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
}

function extension(fileName: string | null): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName?.trim() ?? "");
  return match?.[1]?.toLowerCase() ?? "";
}

function isSpreadsheetExtension(ext: string): ext is keyof typeof SPREADSHEET_MIME_BY_EXTENSION {
  return ext in SPREADSHEET_MIME_BY_EXTENSION;
}

export function isSpreadsheetMime(mimeType: string | null): boolean {
  return SPREADSHEET_MIMES.has(baseMime(mimeType));
}

export type DocumentKind = { kind: "pdf" | "spreadsheet" | "docx"; mimeType: string };

export function isDocxMime(mimeType: string | null): boolean {
  return baseMime(mimeType) === DOCX_MIME;
}

/** Classifies a document by mimetype, with the file extension as tie-breaker. `null` = not supported. */
export function documentKind(mimeType: string | null, fileName: string | null): DocumentKind | null {
  const base = baseMime(mimeType);
  const ext = extension(fileName);
  if (base === PDF_MIME || (GENERIC_MIMES.has(base) && ext === "pdf")) return { kind: "pdf", mimeType: PDF_MIME };
  if (base === DOCX_MIME || (GENERIC_MIMES.has(base) && ext === "docx")) return { kind: "docx", mimeType: DOCX_MIME };
  if (isSpreadsheetExtension(ext) && (SPREADSHEET_MIMES.has(base) || GENERIC_MIMES.has(base))) {
    return { kind: "spreadsheet", mimeType: SPREADSHEET_MIME_BY_EXTENSION[ext] };
  }
  if (SPREADSHEET_MIMES.has(base)) return { kind: "spreadsheet", mimeType: base };
  return null;
}
