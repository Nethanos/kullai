import type { GoogleGenAI } from "@google/genai";
import {
  ExtractionError,
  MAX_INLINE_MEDIA_BYTES,
  base64ByteLength,
  generateJson,
  normalizeMimeType,
  type MediaInput,
} from "./extract";
import { buildListaInstruction } from "./prompt";
import {
  ListaMateriaisIASchema,
  geminiListaResponseSchema,
  toListaMateriais,
  type ItemLista,
  type ListaMateriais,
} from "./schema";

const BLOCOS_EM_PARALELO = 3;

/**
 * Extrai a lista de materiais de uma planilha já convertida em blocos de CSV
 * (ou, com `origem: "texto"`, do texto de um documento do Word).
 * Cada bloco é uma chamada (cabe na saída do modelo); os itens são concatenados na ordem.
 * Retorna `null` quando a planilha não é uma lista de materiais.
 */
export async function extractListaDePlanilha({
  ai,
  model,
  blocos,
  nomeArquivo,
  now,
  origem = "planilha",
}: {
  ai: GoogleGenAI;
  model: string;
  blocos: readonly string[];
  nomeArquivo: string | null;
  now: Date;
  origem?: "planilha" | "texto";
}): Promise<ListaMateriais | null> {
  const systemInstruction = buildListaInstruction(now, origem);
  const resultados: { titulo: string; itens: ItemLista[] }[] = [];

  for (let inicio = 0; inicio < blocos.length; inicio += BLOCOS_EM_PARALELO) {
    const lote = blocos.slice(inicio, inicio + BLOCOS_EM_PARALELO);
    const respostas = await Promise.all(
      lote.map((bloco, index) =>
        generateJson({
          ai,
          model,
          systemInstruction,
          responseSchema: geminiListaResponseSchema,
          zodSchema: ListaMateriaisIASchema,
          maxOutputTokens: 65536,
          rotulo: "lista (planilha/texto)",
          parts: [
            {
              text: [
                `Arquivo: ${nomeArquivo ?? "planilha sem nome"}`,
                `Parte ${inicio + index + 1} de ${blocos.length}`,
                "",
                bloco,
              ].join("\n"),
            },
          ],
        }),
      ),
    );
    resultados.push(...respostas);
  }

  const titulo = resultados.find((resultado) => resultado.itens.length > 0)?.titulo ?? nomeArquivo ?? "Lista de materiais";
  return toListaMateriais({ titulo, itens: resultados.flatMap((resultado) => resultado.itens) });
}

/** Extrai a lista de materiais de um PDF ou imagem (upload pelo app), com a mídia inline. */
export async function extractListaDeMidia({
  ai,
  model,
  media,
  nomeArquivo,
  now,
}: {
  ai: GoogleGenAI;
  model: string;
  media: MediaInput;
  nomeArquivo: string | null;
  now: Date;
}): Promise<ListaMateriais | null> {
  if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
    throw new ExtractionError("Arquivo acima do limite para leitura pela IA.");
  }
  const lista = await generateJson({
    ai,
    model,
    systemInstruction: buildListaInstruction(now, "documento"),
    responseSchema: geminiListaResponseSchema,
    zodSchema: ListaMateriaisIASchema,
    maxOutputTokens: 65536,
    rotulo: "lista (arquivo)",
    parts: [
      { inlineData: { data: media.base64, mimeType: normalizeMimeType(media.mimeType) } },
      { text: `Arquivo: ${nomeArquivo ?? "sem nome"}` },
    ],
  });
  return toListaMateriais(lista);
}
