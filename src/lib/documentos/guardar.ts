import type { TipoMidia } from "@/lib/extraction/constants";
import { baseMime } from "@/lib/materiais/arquivo";

/**
 * Regras de quais arquivos viram documentos da obra e onde ficam no bucket.
 * Sem dependências de servidor: testado offline.
 */

export const BUCKET_DOCUMENTOS = "documentos";

export type TipoMidiaGuardada = Extract<TipoMidia, "imagem" | "documento">;

/**
 * PDF, Word e planilhas são guardados sempre; foto só quando gerou algum evento
 * (nota, comprovante), para não guardar foto solta de conversa. Áudio e texto nunca.
 */
export function deveGuardar(tipoMidia: TipoMidia, geraEventos: boolean): tipoMidia is TipoMidiaGuardada {
  if (tipoMidia === "documento") return true;
  if (tipoMidia === "imagem") return geraEventos;
  return false;
}

const EXTENSAO_POR_MIME: Readonly<Record<string, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "text/csv": "csv",
};

/** Extensão do arquivo: a do nome, se houver; senão pelo mimetype; `bin` como último recurso. */
export function extensaoDoArquivo(nomeArquivo: string | null, mimeType: string): string {
  const doNome = nomeArquivo?.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase();
  return doNome ?? EXTENSAO_POR_MIME[baseMime(mimeType)] ?? "bin";
}

/**
 * Caminho no bucket: `<obra>/<mensagem>.<ext>`. Determinístico pela mensagem, para que a
 * retentativa do webhook sobrescreva o mesmo arquivo. Ids do app (`app:<uuid>`) viram `app-<uuid>`.
 */
export function caminhoDocumento(obraId: string, messageId: string, nomeArquivo: string | null, mimeType: string): string {
  const arquivo = messageId.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 160);
  return `${obraId}/${arquivo}.${extensaoDoArquivo(nomeArquivo, mimeType)}`;
}

/** Nome do arquivo limpo para exibição/download (sem caminho, até 255 caracteres). */
export function limparNomeArquivo(nomeArquivo: string | null): string | null {
  const nome = nomeArquivo?.split(/[\\/]/).at(-1)?.trim() ?? "";
  return nome === "" ? null : nome.slice(0, 255);
}
