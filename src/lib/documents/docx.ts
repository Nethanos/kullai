import { inflateRawSync } from "node:zlib";

/**
 * Text of a Word document (.docx), extracted on the server: Gemini does not read .docx.
 * A .docx is a zip; the body is in `word/document.xml`. Reads only what is needed from the zip
 * (central directory → entry → inflate) without dependencies, with limits against zip bombs.
 */

/** Text sent to the AI: enough for meeting notes, quotes and lists; the rest is cut off with a notice. */
export const MAX_DOCX_CHARS = 60_000;
const MAX_XML_BYTES = 50 * 1024 * 1024;

export class DocxError extends Error {
  constructor(
    readonly reason: "unreadable" | "empty",
    message: string,
  ) {
    super(message);
    this.name = "DocxError";
  }
}

const END_OF_DIRECTORY_SIGNATURE = 0x06054b50;
const DIRECTORY_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/** Decompressed content of a zip entry; `null` if it does not exist. Throws on a corrupted zip. */
function readZipEntry(bytes: Uint8Array, name: string): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  // The end-of-directory record is in the last 22 bytes + comment (up to 64 KB).
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === END_OF_DIRECTORY_SIGNATURE) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new DocxError("unreadable", "Arquivo não é um .docx válido.");

  const total = view.getUint16(end + 10, true);
  let position = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (view.getUint32(position, true) !== DIRECTORY_SIGNATURE) {
      throw new DocxError("unreadable", "Arquivo .docx corrompido.");
    }
    const method = view.getUint16(position + 10, true);
    const compressedSize = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const localOffset = view.getUint32(position + 42, true);
    const entryName = decoder.decode(bytes.subarray(position + 46, position + 46 + nameLength));

    if (entryName === name) {
      if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
        throw new DocxError("unreadable", "Arquivo .docx corrompido.");
      }
      const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
      const data = bytes.subarray(start, start + compressedSize);
      if (method === 0) return data;
      if (method === 8) return new Uint8Array(inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES }));
      throw new DocxError("unreadable", "Compressão do .docx não suportada.");
    }
    position += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (original: string, entity: string) => {
    if (!entity.startsWith("#")) return ENTITIES[entity.toLowerCase()] ?? original;
    const code = entity[1]?.toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
    return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  });
}

/**
 * Converts the body XML to text: paragraphs into lines, tables into lines with cells
 * separated by " | " (preserves the structure of quotes and lists).
 */
export function docxXmlToText(xml: string): string {
  let output = "";
  let inText = false;
  let cellDepth = 0;
  for (const match of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const [, closing, tag, selfClosing, text] = match;
    if (text !== undefined) {
      if (inText) output += decodeEntities(text);
      continue;
    }
    if (tag === "w:t") {
      inText = closing === "" && selfClosing === "";
    } else if (closing === "/") {
      if (tag === "w:p") output += cellDepth > 0 ? " " : "\n";
      else if (tag === "w:tc") {
        cellDepth = Math.max(0, cellDepth - 1);
        output += " | ";
      } else if (tag === "w:tr") output += "\n";
    } else if (tag === "w:tc" && selfClosing === "") {
      cellDepth += 1;
    } else if (tag === "w:tab") {
      output += "\t";
    } else if (tag === "w:br" || tag === "w:cr") {
      output += cellDepth > 0 ? " " : "\n";
    }
  }
  return output
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/\s*\|\s*$/, "").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Text of the .docx, cut at `MAX_DOCX_CHARS`. Throws `DocxError` if unreadable or empty. */
export function docxToText(bytes: Uint8Array): { text: string; truncated: boolean } {
  let xml: Uint8Array | null;
  try {
    xml = readZipEntry(bytes, "word/document.xml");
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError("unreadable", "Arquivo .docx corrompido.");
  }
  if (xml === null) throw new DocxError("unreadable", "Arquivo não é um documento do Word.");

  const text = docxXmlToText(new TextDecoder().decode(xml));
  if (text === "") throw new DocxError("empty", "O documento está vazio.");
  return text.length > MAX_DOCX_CHARS
    ? { text: text.slice(0, MAX_DOCX_CHARS), truncated: true }
    : { text, truncated: false };
}
