/**
 * Compares AI models on a set of messages with known answers: accuracy, cost and latency.
 *
 *   npm run ai:compare -- --cases scripts/eval/cases.example.json \
 *     --models gemini:gemini-3.6-flash,gemini:gemini-3.1-flash-lite,openai:gpt-6-luna@none,anthropic:claude-haiku-5-5@none \
 *     --transcriber groq:whisper-large-v3-turbo --env /path/to/keys.env
 *
 * Every case runs through the same `extractEvent` as production (prompt, schema and Zod), so the
 * only variable is the model. Paid: each model × case is one call (plus transcription for audio
 * on models that don't read it). `--dry` checks the cases and keys without calling anything.
 *
 * Options:
 *   --cases <file>        JSON with `{ now, cases: [...] }` (format in scripts/eval/README.md)
 *   --models <a,b,...>    model specs (`provider:model[@effort]`, see src/lib/ai/registry.ts)
 *   --transcriber <spec>  speech-to-text for models that don't read audio
 *   --env <file>          extra env file with API keys (besides .env.local)
 *   --only <id,...>       run only these cases
 *   --out <dir>           where to write the full results (default .eval/, git-ignored)
 *   --concurrency <n>     parallel calls per model (default 3)
 *   --dry                 validate and exit
 *
 * Results contain the messages: keep `.eval/` out of git and delete it when done.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { API_KEY_VARIABLES, createModel, createTranscriber, formatModelSpec, parseModelSpec, type ApiKeys, type ModelSpec } from "../src/lib/ai/registry";
import { PROVIDERS } from "../src/lib/ai/types";
import { extractEvent, type AiModels, type MediaInput } from "../src/lib/extraction/extract";
import type { Extraction } from "../src/lib/extraction/schema";
import { withUsageSink, type UsageRecord } from "../src/lib/extraction/usage";
import { MODEL_PRICES, TRANSCRIPTION_PRICES } from "./model-prices";

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

/** Expected value of a field: exact (numbers ±0.01, text ignoring case/accents) or `~fragment`. */
const Expected = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const ExpectedEvent = z
  .object({ event_type: z.enum(["task", "expense", "daily_log", "materials_list"]) })
  .catchall(z.record(z.string(), Expected));

const Case = z.object({
  id: z.string().min(1),
  text: z.string().nullable().default(null),
  /** File next to the cases JSON (photo, voice note, PDF). */
  media: z.string().optional(),
  mimeType: z.string().optional(),
  /** Free label to group results (default: media type). */
  group: z.string().optional(),
  /** Only the listed events and fields are scored; `events: []` = nothing actionable. */
  expect: z.object({ events: z.array(ExpectedEvent) }),
});

const CasesFile = z.object({
  /** Reference instant for relative dates ("sexta", "amanhã"). */
  now: z.iso.datetime({ offset: true }),
  cases: z.array(Case).min(1),
});

type Case = z.infer<typeof Case>;
type ExpectedEvent = z.infer<typeof ExpectedEvent>;

const MIME_BY_EXTENSION: Record<string, string> = {
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

function loadMedia(testCase: Case, baseDir: string): MediaInput | null {
  if (testCase.media === undefined) return null;
  const path = resolve(baseDir, testCase.media);
  const mimeType = testCase.mimeType ?? MIME_BY_EXTENSION[extname(path).toLowerCase()];
  if (mimeType === undefined) throw new Error(`${testCase.id}: unknown type for ${testCase.media}; set mimeType`);
  return { base64: readFileSync(path).toString("base64"), mimeType };
}

function groupOf(testCase: Case, media: MediaInput | null): string {
  if (testCase.group) return testCase.group;
  if (media === null) return "text";
  if (media.mimeType.startsWith("audio/")) return "audio";
  if (media.mimeType.startsWith("image/")) return "image";
  return "document";
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function fieldMatches(expected: z.infer<typeof Expected>, actual: unknown): boolean {
  if (expected === null) return actual === null;
  if (typeof expected === "number") return typeof actual === "number" && Math.abs(actual - expected) <= 0.01;
  if (typeof expected === "boolean") return actual === expected;
  if (typeof actual !== "string") return false;
  return expected.startsWith("~") ? normalize(actual).includes(normalize(expected.slice(1))) : normalize(actual) === normalize(expected);
}

interface Score {
  /** Same event types (as a multiset) as expected. */
  typesOk: boolean;
  fields: number;
  fieldsOk: number;
  misses: string[];
}

function eventValue(event: Extraction["events"][number], group: string, field: string): unknown {
  const sub: unknown = event[event.event_type];
  if (group !== event.event_type || typeof sub !== "object" || sub === null) return undefined;
  return Object.entries(sub).find(([key]) => key === field)?.[1];
}

function score(expected: readonly ExpectedEvent[], actual: Extraction): Score {
  const sortedTypes = (types: string[]) => [...types].sort().join(",");
  const typesOk = sortedTypes(expected.map((e) => e.event_type)) === sortedTypes(actual.events.map((e) => e.event_type));
  const used = new Set<number>();
  let fields = 0;
  let fieldsOk = 0;
  const misses: string[] = [];
  for (const want of expected) {
    const index = actual.events.findIndex((event, i) => !used.has(i) && event.event_type === want.event_type);
    if (index >= 0) used.add(index);
    const got = index >= 0 ? actual.events[index] : undefined;
    for (const [group, values] of Object.entries(want)) {
      if (group === "event_type" || typeof values !== "object" || values === null) continue;
      for (const [field, value] of Object.entries(values)) {
        fields += 1;
        const actualValue = got === undefined ? undefined : eventValue(got, group, field);
        if (got !== undefined && fieldMatches(value, actualValue)) fieldsOk += 1;
        else misses.push(`${group}.${field}: expected ${JSON.stringify(value)}, got ${JSON.stringify(actualValue)}`);
      }
    }
  }
  if (!typesOk) misses.unshift(`types: expected [${expected.map((e) => e.event_type)}], got [${actual.events.map((e) => e.event_type)}]`);
  return { typesOk, fields, fieldsOk, misses };
}

// ---------------------------------------------------------------------------
// Cost
// ---------------------------------------------------------------------------

/** USD of a call, or null when the model has no price in scripts/model-prices.ts. */
function costUsd(record: UsageRecord): number | null {
  const key = `${record.provider}:${record.model}`;
  if (record.operation === "transcription") {
    const price = TRANSCRIPTION_PRICES[key];
    if (price === undefined || record.audioSeconds === null) return null;
    return (Math.max(record.audioSeconds, price.minimumSeconds ?? 0) / 60) * price.perMinute;
  }
  const price = MODEL_PRICES[key];
  if (price === undefined) return null;
  const plain = record.inputTokens - record.cachedTokens - record.cacheWriteTokens - record.audioTokens;
  return (
    (Math.max(plain, 0) * price.input +
      record.audioTokens * (price.audioInput ?? price.input) +
      record.cachedTokens * price.cachedInput +
      record.cacheWriteTokens * (price.cacheWrite ?? price.input) +
      (record.outputTokens + record.thinkingTokens) * price.output) /
    1e6
  );
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

interface CaseResult {
  id: string;
  group: string;
  ok: boolean;
  error: string | null;
  score: Score | null;
  /** Sum of the calls; null if any call has no price. */
  costUsd: number | null;
  latencyMs: number;
  usage: UsageRecord[];
  output: Extraction | null;
}

async function runCase(ai: AiModels, testCase: Case, media: MediaInput | null, now: Date, group: string): Promise<CaseResult> {
  const usage: UsageRecord[] = [];
  const started = performance.now();
  let output: Extraction | null = null;
  let error: string | null = null;
  try {
    output = await withUsageSink(
      async (record) => {
        usage.push(record);
      },
      () => extractEvent({ ai, text: testCase.text, media, now }),
    );
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  const latencyMs = performance.now() - started;
  const costs = usage.map(costUsd);
  const caseScore = output === null ? null : score(testCase.expect.events, output);
  return {
    id: testCase.id,
    group,
    ok: caseScore !== null && caseScore.typesOk && caseScore.fieldsOk === caseScore.fields,
    error,
    score: caseScore,
    costUsd: costs.some((cost) => cost === null) ? null : costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0),
    latencyMs,
    usage,
    output,
  };
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) results[index] = await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

function summarize(results: CaseResult[]) {
  const scored = results.filter((r) => r.score !== null);
  const fields = scored.reduce((sum, r) => sum + (r.score?.fields ?? 0), 0);
  const fieldsOk = scored.reduce((sum, r) => sum + (r.score?.fieldsOk ?? 0), 0);
  const priced = results.filter((r) => r.costUsd !== null);
  const avgCost = priced.length === results.length && results.length > 0
    ? priced.reduce((sum, r) => sum + (r.costUsd ?? 0), 0) / results.length
    : null;
  return {
    cases: results.length,
    passed: results.filter((r) => r.ok).length,
    types: scored.filter((r) => r.score?.typesOk).length,
    fieldAccuracy: fields === 0 ? null : fieldsOk / fields,
    errors: results.filter((r) => r.error !== null).length,
    avgCostUsd: avgCost,
    p50Ms: percentile(results.map((r) => r.latencyMs), 50),
    p95Ms: percentile(results.map((r) => r.latencyMs), 95),
  };
}

const pct = (part: number, total: number) => (total === 0 ? "—" : `${Math.round((100 * part) / total)}%`);
const usd = (value: number | null) => (value === null ? "no price" : `$${value.toFixed(5)}`);

function apiKeys(): ApiKeys {
  return Object.fromEntries(
    PROVIDERS.map((provider) => [provider, process.env[API_KEY_VARIABLES[provider]]?.trim() || undefined]),
  );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: "string" },
      models: { type: "string" },
      transcriber: { type: "string" },
      env: { type: "string" },
      only: { type: "string" },
      out: { type: "string", default: ".eval" },
      concurrency: { type: "string", default: "3" },
      dry: { type: "boolean", default: false },
    },
  });
  if (values.cases === undefined || values.models === undefined) {
    throw new Error("Usage: npm run ai:compare -- --cases <file> --models <spec,...> [--transcriber <spec>] [--env <file>] [--dry]");
  }
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (values.env !== undefined) process.loadEnvFile(values.env);
  const keys = apiKeys();

  const casesPath = resolve(values.cases);
  const file = CasesFile.parse(JSON.parse(readFileSync(casesPath, "utf8")));
  const only = values.only?.split(",").map((id) => id.trim());
  const cases = file.cases.filter((c) => only === undefined || only.includes(c.id));
  const loaded = cases.map((testCase) => {
    const media = loadMedia(testCase, dirname(casesPath));
    return { testCase, media, group: groupOf(testCase, media) };
  });

  const specs: ModelSpec[] = values.models.split(",").map((spec) => parseModelSpec(spec));
  const transcriberSpec = values.transcriber === undefined ? null : parseModelSpec(values.transcriber);
  const missing = [...specs, ...(transcriberSpec ? [transcriberSpec] : [])]
    .map((spec) => spec.provider)
    .filter((provider, index, all) => all.indexOf(provider) === index && keys[provider] === undefined)
    .map((provider) => API_KEY_VARIABLES[provider]);
  const groups = [...new Set(loaded.map((l) => l.group))];
  console.log(`${loaded.length} cases (${groups.map((g) => `${loaded.filter((l) => l.group === g).length} ${g}`).join(", ")}) × ${specs.length} models`);
  if (missing.length > 0) throw new Error(`Missing keys: ${missing.join(", ")} (use --env <file>)`);
  if (values.dry) return;

  const now = new Date(file.now);
  const concurrency = Math.max(1, Number.parseInt(values.concurrency, 10) || 3);
  const transcriber = transcriberSpec === null ? null : createTranscriber(transcriberSpec, keys);
  const runs = await Promise.all(
    specs.map(async (spec) => {
      const ai: AiModels = { model: createModel(spec, keys), transcriber };
      const results = await mapLimit(loaded, concurrency, ({ testCase, media, group }) => runCase(ai, testCase, media, now, group));
      return { model: formatModelSpec(spec), results };
    }),
  );

  console.log("\nmodel".padEnd(60) + "pass   types  fields errors  cost/msg     p50     p95");
  for (const { model, results } of runs) {
    const s = summarize(results);
    console.log(
      `${model.padEnd(59)}${pct(s.passed, s.cases).padStart(4)}   ${pct(s.types, s.cases).padStart(4)}  ${(s.fieldAccuracy === null ? "—" : `${Math.round(100 * s.fieldAccuracy)}%`).padStart(5)}  ${String(s.errors).padStart(5)}  ${usd(s.avgCostUsd).padStart(9)}  ${`${(s.p50Ms / 1000).toFixed(1)}s`.padStart(6)}  ${`${(s.p95Ms / 1000).toFixed(1)}s`.padStart(6)}`,
    );
    for (const group of groups) {
      const g = summarize(results.filter((r) => r.group === group));
      console.log(`  ${group.padEnd(57)}${pct(g.passed, g.cases).padStart(4)}   ${pct(g.types, g.cases).padStart(4)}  ${(g.fieldAccuracy === null ? "—" : `${Math.round(100 * g.fieldAccuracy)}%`).padStart(5)}  ${String(g.errors).padStart(5)}  ${usd(g.avgCostUsd).padStart(9)}  ${`${(g.p50Ms / 1000).toFixed(1)}s`.padStart(6)}`);
    }
  }

  console.log("\nFailures:");
  for (const { model, results } of runs) {
    for (const result of results.filter((r) => !r.ok)) {
      const reason = result.error ?? result.score?.misses.join("; ") ?? "";
      console.log(`  ${model} · ${result.id}: ${reason}`);
    }
  }

  mkdirSync(values.out, { recursive: true });
  const outFile = join(values.out, `compare-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(outFile, JSON.stringify({ cases: casesPath, now: file.now, transcriber: values.transcriber ?? null, runs }, null, 2));
  console.log(`\nFull results (outputs, tokens, cost per call): ${outFile}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
