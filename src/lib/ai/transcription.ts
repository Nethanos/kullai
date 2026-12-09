import OpenAI, { toFile } from "openai";
import { OPENAI_COMPATIBLE, type OpenAICompatibleProvider } from "./openai-compatible";
import { normalizeMimeType, type Transcriber } from "./types";

/**
 * Speech-to-text for models that don't read audio (every provider except Gemini).
 * OpenAI, Groq, DeepInfra and Mistral expose the same `/audio/transcriptions` API.
 */

/** Vocabulary hint: the recordings are construction-site voice notes in Brazilian Portuguese. */
const PROMPT =
  "Áudio de WhatsApp de uma obra ou reforma no Brasil: materiais, medidas, pagamentos em reais, prazos e profissionais (pedreiro, eletricista, encanador, gesseiro, pintor, arquiteta).";

const EXTENSIONS: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "audio/flac": "flac",
};

export function openAICompatibleTranscriber({
  provider,
  apiKey,
  model,
}: {
  provider: OpenAICompatibleProvider;
  apiKey: string;
  model: string;
}): Transcriber {
  const api = new OpenAI({ apiKey, baseURL: OPENAI_COMPATIBLE[provider].baseURL });
  // `gpt-transcribe` takes a list of candidate languages; Whisper-family models, a single one.
  const language = model.startsWith("gpt-transcribe") ? { languages: ["pt"] } : { language: "pt" };
  return {
    provider,
    model,
    async transcribe({ base64, mimeType }) {
      const type = normalizeMimeType(mimeType);
      const bytes = Buffer.from(base64, "base64");
      const file = await toFile(bytes, `audio.${EXTENSIONS[type] ?? "ogg"}`, { type });
      const result = await api.audio.transcriptions.create({ file, model, prompt: PROMPT, ...language });
      return { text: result.text.trim(), audioSeconds: oggDurationSeconds(bytes) };
    },
  };
}

/**
 * Duration of an Ogg Opus file (WhatsApp voice notes), from the last page's granule position
 * (48 kHz samples) minus the encoder pre-skip. `null` for any other container.
 */
export function oggDurationSeconds(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isPage = (offset: number) =>
    offset >= 0 && offset + 27 <= bytes.length && bytes[offset] === 0x4f && bytes[offset + 1] === 0x67 && bytes[offset + 2] === 0x67 && bytes[offset + 3] === 0x53;
  if (!isPage(0)) return null;

  // First page: header (27 bytes) + segment table, then the OpusHead packet (pre-skip at byte 10).
  const segments = bytes[26] ?? 0;
  const head = 27 + segments;
  const isOpus = head + 12 <= bytes.length && new TextDecoder().decode(bytes.subarray(head, head + 8)) === "OpusHead";
  if (!isOpus) return null;
  const preSkip = view.getUint16(head + 10, true);

  for (let offset = bytes.length - 27; offset >= 0; offset -= 1) {
    if (!isPage(offset)) continue;
    const granule = view.getBigInt64(offset + 6, true);
    return granule > BigInt(0) ? Math.max(Number(granule) - preSkip, 0) / 48_000 : null;
  }
  return null;
}
