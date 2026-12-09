import {
  ExtractionError,
  MAX_INLINE_MEDIA_BYTES,
  base64ByteLength,
  assertReadable,
  generateJson,
  normalizeMimeType,
  type AiModels,
  type MediaInput,
} from "./extract";
import { buildListInstruction } from "./prompt";
import {
  MaterialsListAISchema,
  listOutputSchema,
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
  chunks,
  fileName,
  now,
  source = "spreadsheet",
}: {
  ai: AiModels;
  chunks: readonly string[];
  fileName: string | null;
  now: Date;
  source?: "spreadsheet" | "text";
}): Promise<MaterialsList | null> {
  const system = buildListInstruction(now, source);
  const results: { title: string; items: ListItem[] }[] = [];

  for (let start = 0; start < chunks.length; start += PARALLEL_CHUNKS) {
    const batch = chunks.slice(start, start + PARALLEL_CHUNKS);
    const responses = await Promise.all(
      batch.map((chunk, index) =>
        generateJson({
          model: ai.model,
          system,
          schemaName: "materials_list",
          schema: listOutputSchema,
          zodSchema: MaterialsListAISchema,
          maxOutputTokens: 65536,
          label: "list (spreadsheet/text)",
          content: [
            {
              kind: "text",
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
  media,
  fileName,
  now,
}: {
  ai: AiModels;
  media: MediaInput;
  fileName: string | null;
  now: Date;
}): Promise<MaterialsList | null> {
  if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
    throw new ExtractionError("File exceeds the size limit for AI reading.");
  }
  const mimeType = normalizeMimeType(media.mimeType);
  assertReadable(ai.model, mimeType);
  const list = await generateJson({
    model: ai.model,
    system: buildListInstruction(now, "document"),
    schemaName: "materials_list",
    schema: listOutputSchema,
    zodSchema: MaterialsListAISchema,
    maxOutputTokens: 65536,
    label: "list (file)",
    content: [
      { kind: "media", base64: media.base64, mimeType, fileName: fileName ?? undefined },
      { kind: "text", text: `Arquivo: ${fileName ?? "sem nome"}` },
    ],
  });
  return toMaterialsList(list);
}
