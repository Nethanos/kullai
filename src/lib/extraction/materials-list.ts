import type { GoogleGenAI } from "@google/genai";
import {
  ExtractionError,
  MAX_INLINE_MEDIA_BYTES,
  base64ByteLength,
  generateJson,
  normalizeMimeType,
  type MediaInput,
} from "./extract";
import { buildListInstruction } from "./prompt";
import {
  MaterialsListAISchema,
  geminiListResponseSchema,
  toMaterialsList,
  type ListItem,
  type MaterialsList,
} from "./schema";

const PARALLEL_CHUNKS = 3;

/**
 * Extracts the materials list from a spreadsheet already converted into CSV chunks
 * (or, with `source: "text"`, from the text of a Word document).
 * Each chunk is one call (fits in the model's output); items are concatenated in order.
 * Returns `null` when the spreadsheet is not a materials list.
 */
export async function extractListFromSpreadsheet({
  ai,
  model,
  chunks,
  fileName,
  now,
  source = "spreadsheet",
}: {
  ai: GoogleGenAI;
  model: string;
  chunks: readonly string[];
  fileName: string | null;
  now: Date;
  source?: "spreadsheet" | "text";
}): Promise<MaterialsList | null> {
  const systemInstruction = buildListInstruction(now, source);
  const results: { title: string; items: ListItem[] }[] = [];

  for (let start = 0; start < chunks.length; start += PARALLEL_CHUNKS) {
    const batch = chunks.slice(start, start + PARALLEL_CHUNKS);
    const responses = await Promise.all(
      batch.map((chunk, index) =>
        generateJson({
          ai,
          model,
          systemInstruction,
          responseSchema: geminiListResponseSchema,
          zodSchema: MaterialsListAISchema,
          maxOutputTokens: 65536,
          label: "list (spreadsheet/text)",
          parts: [
            {
              text: [
                `Arquivo: ${fileName ?? "planilha sem nome"}`,
                `Parte ${start + index + 1} de ${chunks.length}`,
                "",
                chunk,
              ].join("\n"),
            },
          ],
        }),
      ),
    );
    results.push(...responses);
  }

  const title = results.find((result) => result.items.length > 0)?.title ?? fileName ?? "Lista de materiais";
  return toMaterialsList({ title, items: results.flatMap((result) => result.items) });
}

/** Extracts the materials list from a PDF or image (uploaded through the app), with the media inline. */
export async function extractListFromMedia({
  ai,
  model,
  media,
  fileName,
  now,
}: {
  ai: GoogleGenAI;
  model: string;
  media: MediaInput;
  fileName: string | null;
  now: Date;
}): Promise<MaterialsList | null> {
  if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
    throw new ExtractionError("File exceeds the size limit for AI reading.");
  }
  const list = await generateJson({
    ai,
    model,
    systemInstruction: buildListInstruction(now, "document"),
    responseSchema: geminiListResponseSchema,
    zodSchema: MaterialsListAISchema,
    maxOutputTokens: 65536,
    label: "list (file)",
    parts: [
      { inlineData: { data: media.base64, mimeType: normalizeMimeType(media.mimeType) } },
      { text: `Arquivo: ${fileName ?? "sem nome"}` },
    ],
  });
  return toMaterialsList(list);
}
