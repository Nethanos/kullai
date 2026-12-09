import { Type, type Schema } from "@google/genai";

/**
 * Provider-neutral description of a structured AI response.
 *
 * Written once per contract (see `src/lib/extraction/schema.ts`) and converted to each provider's
 * dialect: Gemini's `responseSchema` (`toGeminiSchema`) or the strict JSON Schema used by OpenAI-
 * compatible APIs and Claude (`toStrictJsonSchema`). The subset is what all of them enforce:
 *  - every object property is required (absence is expressed with `nullable`);
 *  - property order is the declaration order (Gemini generates in that order);
 *  - no numeric/string constraints: Zod validates values after the call.
 */
export type OutputSchema = StringSchema | ScalarSchema | ArraySchema | ObjectSchema;

interface Common {
  description?: string;
  nullable?: boolean;
}

export interface StringSchema extends Common {
  type: "string";
  enum?: readonly string[];
}

export interface ScalarSchema extends Common {
  type: "number" | "integer" | "boolean";
}

export interface ArraySchema extends Common {
  type: "array";
  items: OutputSchema;
  /** Enforced by Gemini; strict JSON Schema dialects don't support it, so it becomes a hint there. */
  maxItems?: number;
}

export interface ObjectSchema extends Common {
  type: "object";
  properties: Readonly<Record<string, OutputSchema>>;
}

const GEMINI_TYPES = {
  string: Type.STRING,
  number: Type.NUMBER,
  integer: Type.INTEGER,
  boolean: Type.BOOLEAN,
  array: Type.ARRAY,
  object: Type.OBJECT,
} as const;

/** Gemini `responseSchema`: `nullable` flag, `propertyOrdering` and `maxItems` as a string. */
export function toGeminiSchema(schema: OutputSchema): Schema {
  const result: Schema = { type: GEMINI_TYPES[schema.type] };
  if (schema.nullable !== undefined) result.nullable = schema.nullable;
  if (schema.description !== undefined) result.description = schema.description;
  switch (schema.type) {
    case "string":
      if (schema.enum) result.enum = [...schema.enum];
      break;
    case "array":
      result.items = toGeminiSchema(schema.items);
      if (schema.maxItems !== undefined) result.maxItems = String(schema.maxItems);
      break;
    case "object": {
      const keys = Object.keys(schema.properties);
      result.properties = Object.fromEntries(keys.map((key) => [key, toGeminiSchema(schema.properties[key] ?? never(key))]));
      result.required = keys;
      result.propertyOrdering = keys;
      break;
    }
  }
  return result;
}

export type JsonSchema = { [key: string]: JsonValue };
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * Strict JSON Schema (OpenAI Structured Outputs, Claude `output_config.format`): every object closed
 * with `additionalProperties: false`, every property required, nullable as `anyOf [..., null]`.
 * `maxItems` is not supported by those dialects: it goes into the description (Zod enforces it).
 */
export function toStrictJsonSchema(schema: OutputSchema): JsonSchema {
  const description = [schema.description, schema.type === "array" && schema.maxItems !== undefined ? `No máximo ${schema.maxItems} itens.` : undefined]
    .filter((part) => part !== undefined)
    .join(" ");
  const base: JsonSchema = { type: schema.type };
  switch (schema.type) {
    case "string":
      if (schema.enum) base.enum = [...schema.enum];
      break;
    case "array":
      base.items = toStrictJsonSchema(schema.items);
      break;
    case "object": {
      const keys = Object.keys(schema.properties);
      base.properties = Object.fromEntries(keys.map((key) => [key, toStrictJsonSchema(schema.properties[key] ?? never(key))]));
      base.required = keys;
      base.additionalProperties = false;
      break;
    }
  }
  if (!schema.nullable) return description === "" ? base : { ...base, description };
  // The description goes on the wrapper so it is read whatever branch the model takes.
  const wrapper: JsonSchema = { anyOf: [base, { type: "null" }] };
  return description === "" ? wrapper : { ...wrapper, description };
}

function never(key: string): never {
  throw new Error(`Output schema property '${key}' disappeared during conversion`);
}
