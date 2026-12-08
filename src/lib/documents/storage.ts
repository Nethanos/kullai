import type { MediaType } from "@/lib/extraction/constants";
import { baseMime } from "@/lib/materials/file-types";

/**
 * Rules for which files become project documents and where they live in the bucket.
 * No server dependencies: tested offline.
 */

export const DOCUMENTS_BUCKET = "documents";

export type StoredMediaType = Extract<MediaType, "image" | "document">;

/**
 * PDF, Word and spreadsheets are always stored; a photo only when it produced some event
 * (receipt), so as not to store loose chat photos. Audio and text never.
 */
export function shouldStore(mediaType: MediaType, producesEvents: boolean): mediaType is StoredMediaType {
  if (mediaType === "document") return true;
  if (mediaType === "image") return producesEvents;
  return false;
}

const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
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

/** File extension: the one from the name, if any; otherwise from the mimetype; `bin` as a last resort. */
export function fileExtension(fileName: string | null, mimeType: string): string {
  const fromName = fileName?.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase();
  return fromName ?? EXTENSION_BY_MIME[baseMime(mimeType)] ?? "bin";
}

/**
 * Path in the bucket: `<project>/<message>.<ext>`. Deterministic per message, so that the
 * webhook retry overwrites the same file. App ids (`app:<uuid>`) become `app-<uuid>`.
 */
export function documentPath(projectId: string, messageId: string, fileName: string | null, mimeType: string): string {
  const file = messageId.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 160);
  return `${projectId}/${file}.${fileExtension(fileName, mimeType)}`;
}

/** File name cleaned for display/download (no path, up to 255 characters). */
export function cleanFileName(fileName: string | null): string | null {
  const name = fileName?.split(/[\\/]/).at(-1)?.trim() ?? "";
  return name === "" ? null : name.slice(0, 255);
}
