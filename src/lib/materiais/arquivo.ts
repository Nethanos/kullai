/**
 * Tipos de documento aceitos na ingestão. Sem dependências: usado pelo parser do webhook,
 * pelo pipeline e pelo upload.
 *
 * - PDF vai inline ao Gemini (classificador).
 * - Planilhas são convertidas em texto no servidor e vão ao extrator de lista de materiais.
 * - Word (.docx) é convertido em texto no servidor e vai ao classificador como texto.
 */

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const PLANILHA_MIME_POR_EXTENSAO = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
} as const;

const PLANILHA_MIMES: ReadonlySet<string> = new Set([
  ...Object.values(PLANILHA_MIME_POR_EXTENSAO),
  "application/csv",
  "text/comma-separated-values",
]);

/** Mimetypes genéricos com que o WhatsApp às vezes manda arquivos: decide pela extensão. */
const MIMES_GENERICOS: ReadonlySet<string> = new Set(["", "application/octet-stream", "text/plain", "application/zip"]);

export function baseMime(mimeType: string | null): string {
  return mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
}

function extensao(fileName: string | null): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName?.trim() ?? "");
  return match?.[1]?.toLowerCase() ?? "";
}

function isExtensaoPlanilha(ext: string): ext is keyof typeof PLANILHA_MIME_POR_EXTENSAO {
  return ext in PLANILHA_MIME_POR_EXTENSAO;
}

export function isPlanilhaMime(mimeType: string | null): boolean {
  return PLANILHA_MIMES.has(baseMime(mimeType));
}

export type TipoDocumento = { tipo: "pdf" | "planilha" | "docx"; mimeType: string };

export function isDocxMime(mimeType: string | null): boolean {
  return baseMime(mimeType) === DOCX_MIME;
}

/** Classifica um documento pelo mimetype, com a extensão do arquivo como desempate. `null` = não suportado. */
export function tipoDocumento(mimeType: string | null, fileName: string | null): TipoDocumento | null {
  const base = baseMime(mimeType);
  const ext = extensao(fileName);
  if (base === PDF_MIME || (MIMES_GENERICOS.has(base) && ext === "pdf")) return { tipo: "pdf", mimeType: PDF_MIME };
  if (base === DOCX_MIME || (MIMES_GENERICOS.has(base) && ext === "docx")) return { tipo: "docx", mimeType: DOCX_MIME };
  if (isExtensaoPlanilha(ext) && (PLANILHA_MIMES.has(base) || MIMES_GENERICOS.has(base))) {
    return { tipo: "planilha", mimeType: PLANILHA_MIME_POR_EXTENSAO[ext] };
  }
  if (PLANILHA_MIMES.has(base)) return { tipo: "planilha", mimeType: base };
  return null;
}
