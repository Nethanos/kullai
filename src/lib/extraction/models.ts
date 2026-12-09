import "server-only";
import { getAiEnv } from "@/env";
import { createModel, createTranscriber, parseModelSpec } from "@/lib/ai/registry";
import type { AiModels } from "./extract";

let models: AiModels | null = null;

/** Configured models (`AI_MODEL`, `AI_TRANSCRIBER`), created once per process. */
export function getAiModels(): AiModels {
  if (models === null) {
    const env = getAiEnv();
    models = {
      model: createModel(parseModelSpec(env.model), env.keys),
      transcriber: env.transcriber === null ? null : createTranscriber(parseModelSpec(env.transcriber), env.keys),
    };
  }
  return models;
}
