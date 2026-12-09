/**
 * List prices (USD) of the models compared by `scripts/compare-models.ts`, read on 2026-12-09.
 * Per 1M tokens, except `perMinute` (transcription). Production costs come from `ai_model_prices`;
 * this table only serves the comparison, so a missing model just shows "no price".
 *
 * Sources:
 *  - Gemini: https://aistudio.google.com/docs/pricing (3.5 Flash routes to 3.6 Flash: /docs/deprecations)
 *  - OpenAI: https://developers.openai.com/api/docs/pricing
 *  - Claude: https://platform.claude.com/docs/en/about-claude/pricing
 *  - DeepInfra: https://deepinfra.com/pricing · Groq: https://console.groq.com/docs/models
 *  - Mistral: https://docs.mistral.ai/inference/pricing
 */
export interface Price {
  input: number;
  /** Audio input, when priced differently (Gemini Flash-Lite). */
  audioInput?: number;
  cachedInput: number;
  /** Cache writes (Claude: 1.25× input for the 5-minute cache). */
  cacheWrite?: number;
  output: number;
}

export interface TranscriptionPrice {
  perMinute: number;
  /** Minimum billed seconds per request (Groq: 10 s). */
  minimumSeconds?: number;
}

/** Gemini Flash prices double on 2027-01-01: the comparison uses the 2027 price (what we'd pay). */
export const MODEL_PRICES: Record<string, Price> = {
  "gemini:gemini-3.8-flash": { input: 1.5, cachedInput: 0.15, output: 7.5 },
  "gemini:gemini-3.6-flash": { input: 1.5, cachedInput: 0.15, output: 7.5 },
  "gemini:gemini-3.5-flash": { input: 1.5, cachedInput: 0.15, output: 7.5 },
  "gemini:gemini-3.5-flash-lite": { input: 0.3, cachedInput: 0.03, output: 2.5 },
  "gemini:gemini-3.1-flash-lite": { input: 0.25, audioInput: 0.5, cachedInput: 0.025, output: 1.5 },
  "openai:gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  "openai:gpt-5.6-luna": { input: 0.2, cachedInput: 0.02, cacheWrite: 0.25, output: 1.2 },
  "openai:gpt-6.1-terra": { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
  "anthropic:claude-haiku-5-5": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  "anthropic:claude-sonnet-5-5": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
  "deepinfra:mistralai/Mistral-Small-3.2-24B-Instruct-2506": { input: 0.075, cachedInput: 0.075, output: 0.2 },
  "deepinfra:Qwen/Qwen3-VL-30B-A3B-Instruct": { input: 0.15, cachedInput: 0.15, output: 0.6 },
  "deepinfra:google/gemma-4-26B-A4B-it": { input: 0.07, cachedInput: 0.07, output: 0.34 },
  "mistral:mistral-small-latest": { input: 0.15, cachedInput: 0.15, output: 0.6 },
  "groq:qwen/qwen3.8-27b": { input: 0.8, cachedInput: 0.8, output: 4 },
};

export const TRANSCRIPTION_PRICES: Record<string, TranscriptionPrice> = {
  "openai:gpt-transcribe": { perMinute: 0.0045 },
  "groq:whisper-large-v3-turbo": { perMinute: 0.04 / 60, minimumSeconds: 10 },
  "groq:whisper-large-v3": { perMinute: 0.111 / 60, minimumSeconds: 10 },
  "deepinfra:openai/whisper-large-v3-turbo": { perMinute: 0.0002 },
  "mistral:voxtral-mini-transcribe-3-0": { perMinute: 0.0035 },
};
