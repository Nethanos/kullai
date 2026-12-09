import { anthropicClient } from "./anthropic";
import { geminiClient } from "./gemini";
import { OPENAI_COMPATIBLE, openAICompatibleClient, type OpenAICompatibleProvider } from "./openai-compatible";
import { openAICompatibleTranscriber } from "./transcription";
import { EFFORTS, PROVIDERS, type Effort, type EffortSetting, type ModelClient, type ProviderId, type Transcriber } from "./types";

/**
 * Model selection by text spec: `provider:model[@effort]`.
 *
 *   gemini:gemini-3.6-flash            openai:gpt-6-luna@none (reasoning off)
 *   anthropic:claude-haiku-5-5         deepinfra:mistralai/Mistral-Small-3.2-24B-Instruct-2506
 *   groq:whisper-large-v3-turbo        (transcriber)
 *
 * Used by the app (`AI_MODEL`, `AI_TRANSCRIBER`) and by `scripts/compare-models.ts`.
 */
export interface ModelSpec {
  provider: ProviderId;
  model: string;
  /** `null`: no reasoning setting is sent (the model's own default). */
  effort: EffortSetting;
}

export type ApiKeys = Partial<Record<ProviderId, string>>;

/** Environment variable holding each provider's key (named in error messages). */
export const API_KEY_VARIABLES: Record<ProviderId, string> = {
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  deepinfra: "DEEPINFRA_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
};

/**
 * Default reasoning when the spec has no `@effort`: Gemini 3 at its lowest level (production since
 * the start); the others send nothing, because the accepted values vary by model (models without
 * reasoning reject the parameter). Reasoning is billed as output: turn it off explicitly with
 * `@none` on models that support it (e.g. `openai:gpt-6-luna@none`, `anthropic:claude-haiku-5-5@none`).
 */
const DEFAULT_EFFORT: Record<ProviderId, EffortSetting> = {
  gemini: "low",
  openai: null,
  anthropic: null,
  deepinfra: null,
  groq: null,
  mistral: null,
};

function isProvider(value: string): value is ProviderId {
  return PROVIDERS.some((provider) => provider === value);
}

function isEffort(value: string): value is Effort {
  return EFFORTS.some((effort) => effort === value);
}

function isOpenAICompatible(provider: ProviderId): provider is OpenAICompatibleProvider {
  return provider in OPENAI_COMPATIBLE;
}

export function parseModelSpec(spec: string): ModelSpec {
  const trimmed = spec.trim();
  const colon = trimmed.indexOf(":");
  const provider = colon > 0 ? trimmed.slice(0, colon) : "";
  if (!isProvider(provider)) {
    throw new Error(`Invalid model '${spec}': use provider:model, provider one of ${PROVIDERS.join(", ")}`);
  }
  const rest = trimmed.slice(colon + 1);
  const at = rest.lastIndexOf("@");
  const model = (at >= 0 ? rest.slice(0, at) : rest).trim();
  if (model === "") throw new Error(`Invalid model '${spec}': model name missing`);
  if (at < 0) return { provider, model, effort: DEFAULT_EFFORT[provider] };
  const effort = rest.slice(at + 1).trim();
  if (!isEffort(effort)) throw new Error(`Invalid model '${spec}': effort one of ${EFFORTS.join(", ")}`);
  return { provider, model, effort };
}

export function formatModelSpec({ provider, model, effort }: ModelSpec): string {
  return effort === DEFAULT_EFFORT[provider] || effort === null ? `${provider}:${model}` : `${provider}:${model}@${effort}`;
}

function apiKey(provider: ProviderId, keys: ApiKeys): string {
  const key = keys[provider];
  if (key === undefined || key === "") throw new Error(`${API_KEY_VARIABLES[provider]} is not set (needed by ${provider})`);
  return key;
}

export function createModel(spec: ModelSpec, keys: ApiKeys): ModelClient {
  const key = apiKey(spec.provider, keys);
  const { provider, model, effort } = spec;
  if (provider === "gemini") return geminiClient({ apiKey: key, model, effort });
  if (provider === "anthropic") return anthropicClient({ apiKey: key, model, effort });
  return openAICompatibleClient({ provider, apiKey: key, model, effort });
}

export function createTranscriber(spec: ModelSpec, keys: ApiKeys): Transcriber {
  const { provider, model } = spec;
  if (!isOpenAICompatible(provider)) {
    throw new Error(`Transcription is available from ${Object.keys(OPENAI_COMPATIBLE).join(", ")}, not ${provider}`);
  }
  return openAICompatibleTranscriber({ provider, apiKey: apiKey(provider, keys), model });
}
