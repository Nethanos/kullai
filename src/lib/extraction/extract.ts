import { ThinkingLevel, type GoogleGenAI, type Part, type Schema } from "@google/genai";
import type { z } from "zod";
import { buildSystemInstruction } from "./prompt";
import { ExtractionSchema, geminiResponseSchema, type Extraction } from "./schema";

/** Limite de payload inline do Gemini é 20MB por requisição; reservamos margem para texto/instrução. */
export const MAX_INLINE_MEDIA_BYTES = 18 * 1024 * 1024;

export interface MediaInput {
  /** Conteúdo em base64 (sem prefixo `data:`). */
  base64: string;
  /** Mimetype original informado pela origem (WhatsApp ou upload). */
  mimeType: string;
}

export interface ExtractInput {
  ai: GoogleGenAI;
  model: string;
  /** Texto da mensagem ou legenda da mídia. */
  text: string | null;
  media: MediaInput | null;
  /** Instante de referência para resolver datas relativas. */
  now: Date;
}

/** Remove parâmetros do mimetype (`audio/ogg; codecs=opus` → `audio/ogg`), mantendo o tipo original. */
export function normalizeMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0];
  return (base ?? mimeType).trim().toLowerCase();
}

/** Tamanho decodificado aproximado de um base64. */
export function base64ByteLength(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export class ExtractionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ExtractionError";
  }
}

function buildParts(text: string | null, media: MediaInput | null): Part[] {
  const parts: Part[] = [];
  if (media) {
    if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
      throw new ExtractionError(
        `Mídia excede o limite de ${MAX_INLINE_MEDIA_BYTES / (1024 * 1024)}MB para envio inline ao Gemini`,
      );
    }
    parts.push({ inlineData: { data: media.base64, mimeType: normalizeMimeType(media.mimeType) } });
  }
  const trimmed = text?.trim() ?? "";
  if (trimmed !== "") {
    parts.push({ text: media ? `Legenda/texto que acompanha a mídia:\n${trimmed}` : trimmed });
  }
  if (parts.length === 0) {
    throw new ExtractionError("Mensagem sem texto e sem mídia");
  }
  return parts;
}

export interface GenerateJsonInput<T> {
  ai: GoogleGenAI;
  model: string;
  parts: Part[];
  systemInstruction: string;
  responseSchema: Schema;
  zodSchema: z.ZodType<T>;
  maxOutputTokens?: number;
  /** Nome da chamada no log de uso (ex.: "classificação", "lista"). */
  rotulo: string;
}

interface UsoGemini {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

/**
 * Tokens de cada chamada no log do servidor: entrada (e quanto veio do cache), saída e
 * raciocínio. É a base para acompanhar custo; os valores vêm da própria API.
 */
function registrarUso(rotulo: string, model: string, uso: UsoGemini | undefined): void {
  if (uso === undefined) return;
  const entrada = uso.promptTokenCount ?? 0;
  const cache = uso.cachedContentTokenCount ?? 0;
  console.info(
    `[gemini] ${rotulo} (${model}): entrada ${entrada}${cache > 0 ? ` (${cache} do cache)` : ""}, saída ${uso.candidatesTokenCount ?? 0}, raciocínio ${uso.thoughtsTokenCount ?? 0}`,
  );
}

/** Chamada ao Gemini com saída estruturada, sempre validada com Zod antes de ser devolvida. */
export async function generateJson<T>({
  ai,
  model,
  parts,
  systemInstruction,
  responseSchema,
  zodSchema,
  maxOutputTokens,
  rotulo,
}: GenerateJsonInput<T>): Promise<T> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction,
      // Gemini 3: manter a temperatura padrão (valores baixos degradam o raciocínio) e raciocínio curto,
      // suficiente para classificar e extrair; o nível padrão (alto) deixa a resposta lenta.
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: "application/json",
      responseSchema,
      ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    },
  });

  registrarUso(rotulo, model, response.usageMetadata);

  const raw = response.text;
  if (raw === undefined || raw.trim() === "") {
    const reason = response.candidates?.[0]?.finishReason ?? "desconhecido";
    throw new ExtractionError(`Gemini retornou resposta vazia (finishReason: ${reason})`);
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (cause) {
    const reason = response.candidates?.[0]?.finishReason ?? "desconhecido";
    throw new ExtractionError(`Gemini retornou JSON inválido (finishReason: ${reason})`, { cause });
  }

  const parsed = zodSchema.safeParse(json);
  if (!parsed.success) {
    throw new ExtractionError(`Resposta do Gemini fora do schema: ${parsed.error.message}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/**
 * Classifica e extrai dados estruturados de uma mensagem (texto e/ou mídia) via Gemini.
 * A resposta é sempre validada com Zod antes de ser devolvida.
 */
export async function extractEvent({ ai, model, text, media, now }: ExtractInput): Promise<Extraction> {
  return generateJson({
    ai,
    model,
    parts: buildParts(text, media),
    systemInstruction: buildSystemInstruction(now),
    responseSchema: geminiResponseSchema,
    zodSchema: ExtractionSchema,
    maxOutputTokens: 32768,
    rotulo: "classificação",
  });
}
