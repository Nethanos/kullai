import type { ArraySchema, ObjectSchema, OutputSchema } from "@/lib/ai/output-schema";
import { z } from "zod";
import { EVENT_TYPES, EXPENSE_CATEGORIES, MAX_EVENTS_PER_MESSAGE } from "./constants";

export * from "./constants";

/**
 * Contract for the AI's structured output.
 *
 * Two representations of the same contract:
 *  - `extractionOutputSchema` (provider-neutral, `src/lib/ai/output-schema.ts`): sent to the model
 *    to constrain generation, converted to each provider's dialect;
 *  - `ExtractionSchema` (Zod): validates the received response before any persistence.
 * `scripts/test-extraction.ts` checks that both declare the same fields and enums.
 */

const ISO_DATETIME_PREFIX = /^(\d{4}-\d{2}-\d{2})T/;

/** Required, non-empty string. */
const requiredText = z.string().trim().min(1);

/** Optional string: empty/whitespace becomes `null`. */
const optionalText = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.string().trim().nullable(),
);

/** Optional `YYYY-MM-DD` date. Accepts an ISO datetime (uses only the date part); empty → `null`. */
const optionalIsoDate = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const match = ISO_DATETIME_PREFIX.exec(trimmed);
  return match ? match[1] : trimmed;
}, z.iso.date().nullable());

export const TaskSchema = z.object({
  title: requiredText,
  assignee: requiredText,
  due_date: optionalIsoDate,
  blocks_stage: z.boolean(),
  affected_stage: optionalText,
});

const ExpenseBaseSchema = z.object({
  description: requiredText,
  total_amount: z.number().finite().positive(),
  category: z.enum(EXPENSE_CATEGORIES),
  payee: optionalText,
  paid_on: optionalIsoDate,
});

/** Persisted expense. `suggested_material_ids`: ids of `materials` the AI (or the reviewer) linked to the expense. */
export const ExpenseSchema = ExpenseBaseSchema.extend({
  suggested_material_ids: z.array(z.uuid()).default([]),
});

/** Expense as it comes out of classification. List items are suggested later, separately (`expense-items.ts`). */
export const ExpenseAISchema = ExpenseBaseSchema;

const optionalNonNegative = z.preprocess(
  (value) => (value === "" ? null : value),
  z.number().finite().nonnegative().nullable(),
);

/** Item of a materials list/budget. */
export const ListItemSchema = z.object({
  section: optionalText,
  description: requiredText,
  unit: optionalText,
  quantity: z.preprocess((value) => (value === 0 || value === "" ? null : value), z.number().finite().positive().nullable()),
  unit_price: optionalNonNegative,
  total_amount: optionalNonNegative,
  supplier: optionalText,
});

/** List as it comes out of the AI (may be empty when the file is not a materials list). */
export const MaterialsListAISchema = z.object({
  title: requiredText,
  items: z.array(ListItemSchema),
});

/** List persisted in `extracted_data` of a `materials_list` event. */
export const MaterialsListSchema = MaterialsListAISchema.extend({
  items: z.array(ListItemSchema).min(1),
});

export const DailyLogSchema = z.object({
  area: requiredText,
  progress: requiredText,
  crew: optionalText,
});

export type Task = z.infer<typeof TaskSchema>;
export type Expense = z.infer<typeof ExpenseSchema>;
export type ListItem = z.infer<typeof ListItemSchema>;
export type MaterialsList = z.infer<typeof MaterialsListSchema>;
export type DailyLog = z.infer<typeof DailyLogSchema>;

/** One event of the message, raw shape (no cross-field consistency rules). */
export const AIEventObjectSchema = z.object({
  event_type: z.enum(EVENT_TYPES),
  task: TaskSchema.nullable(),
  expense: ExpenseAISchema.nullable(),
  daily_log: DailyLogSchema.nullable(),
  materials_list: MaterialsListAISchema.nullable(),
});

/** Validated event: the object matching `event_type` is required. */
export const AIEventSchema = AIEventObjectSchema.superRefine((value, ctx) => {
  if (value[value.event_type] === null) {
    ctx.addIssue({
      code: "custom",
      path: [value.event_type],
      message: `event_type '${value.event_type}' requires the '${value.event_type}' object to be filled`,
    });
  }
});

/**
 * AI output for a message: the transcript and one event per actionable subject.
 * Empty `events` = nothing actionable (greeting, small talk…).
 */
export const ExtractionObjectSchema = z.object({
  transcript_or_summary: requiredText,
  events: z.array(AIEventSchema),
});
export const ExtractionSchema = ExtractionObjectSchema;

export type AIEvent = z.infer<typeof AIEventSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

/** Actionable event ready for persistence: `data` carries only the type's sub-object. */
export type ExtractedEvent =
  | { event_type: "task"; data: Task }
  | { event_type: "expense"; data: Expense }
  | { event_type: "daily_log"; data: DailyLog }
  | { event_type: "materials_list"; data: MaterialsList };

/**
 * Normalizes the items of a list: computes the total when there is quantity × unit price and
 * drops lines without a useful description. Returns `null` if no item is left.
 */
export function toMaterialsList(list: z.infer<typeof MaterialsListAISchema>): MaterialsList | null {
  const items = list.items.map((item) => ({
    ...item,
    total_amount:
      item.total_amount ??
      (item.quantity !== null && item.unit_price !== null
        ? Math.round(item.quantity * item.unit_price * 100) / 100
        : null),
  }));
  return items.length === 0 ? null : { title: list.title, items };
}

/**
 * Reduces an AI event to its type's sub-object. Returns `null` for empty lists.
 * Expenses come out without suggested items; the suggestion happens later, only when there are candidates.
 * Throws if the type's object is missing (already rejected by `superRefine`).
 */
export function toExtractedEvent(extraction: AIEvent): ExtractedEvent | null {
  switch (extraction.event_type) {
    case "task":
      if (extraction.task) return { event_type: "task", data: extraction.task };
      break;
    case "expense":
      if (extraction.expense) {
        return { event_type: "expense", data: { ...extraction.expense, suggested_material_ids: [] } };
      }
      break;
    case "daily_log":
      if (extraction.daily_log) return { event_type: "daily_log", data: extraction.daily_log };
      break;
    case "materials_list":
      if (extraction.materials_list) {
        const list = toMaterialsList(extraction.materials_list);
        return list ? { event_type: "materials_list", data: list } : null;
      }
      break;
  }
  throw new Error(`Inconsistent extraction: '${extraction.event_type}' object missing`);
}

/** Persistable events of a message, in the order the AI returned them (at most `MAX_EVENTS_PER_MESSAGE`). */
export function toExtractedEvents(extraction: Extraction): ExtractedEvent[] {
  return extraction.events
    .slice(0, MAX_EVENTS_PER_MESSAGE)
    .map((event) => toExtractedEvent(event))
    .filter((event) => event !== null);
}

const nullableString = (description: string): OutputSchema => ({ type: "string", nullable: true, description });

const dateString = (description: string): OutputSchema => ({
  type: "string",
  nullable: true,
  description: `${description} Formato YYYY-MM-DD.`,
});

const nullableNumber = (description: string): OutputSchema => ({ type: "number", nullable: true, description });

export const listItemOutputSchema = {
  type: "object",
  properties: {
    section: nullableString("Seção/etapa a que o item pertence na planilha (ex.: 'Elétrica', 'Hidráulica'); null se não houver."),
    description: { type: "string", description: "Descrição do material como está na lista (com medidas/modelo)." },
    unit: nullableString("Unidade (un, m, m², m³, kg, sc, cx, l, pç...); null se ausente."),
    quantity: nullableNumber("Quantidade como número (1.5 para 1,5); null se ausente."),
    unit_price: nullableNumber("Preço unitário em reais como número; null se ausente."),
    total_amount: nullableNumber("Total da linha em reais como número; null se ausente."),
    supplier: nullableString("Loja/fornecedor indicado para o item; null se ausente."),
  },
} satisfies ObjectSchema;

function materialsListSchema(description: string, nullable: boolean): ObjectSchema {
  return {
    type: "object",
    nullable,
    description,
    properties: {
      title: { type: "string", description: "Nome curto da lista (ex.: 'Materiais elétrica', 'Orçamento Leroy')." },
      items: {
        type: "array",
        items: listItemOutputSchema,
        description:
          "Um objeto por material. Ignore linhas de título, cabeçalho, subtotal, total geral e linhas vazias. Vazio se o conteúdo não for uma lista de materiais.",
      },
    },
  };
}

/** One event of the message. */
export const eventOutputSchema = {
  type: "object",
  properties: {
    event_type: { type: "string", enum: EVENT_TYPES, description: "Tipo deste evento." },
    task: {
      type: "object",
      nullable: true,
      description: "Preenchido somente quando event_type = task; caso contrário null.",
      properties: {
        title: { type: "string", description: "Ação pendente, curta e imperativa." },
        assignee: {
          type: "string",
          description: "Quem deve executar a ação. Use 'Não definido' se não for mencionado.",
        },
        due_date: dateString("Prazo resolvido para data absoluta; null se não houver prazo."),
        blocks_stage: {
          type: "boolean",
          description: "true se a pendência bloqueia o início ou a continuidade de outra etapa da obra.",
        },
        affected_stage: nullableString("Etapa bloqueada (ex.: 'Elétrica', 'Pintura'); null se não trava."),
      },
    },
    expense: {
      type: "object",
      nullable: true,
      description: "Preenchido somente quando event_type = expense; caso contrário null.",
      properties: {
        description: { type: "string", description: "O que foi pago ou comprado." },
        total_amount: {
          type: "number",
          description: "Valor total em reais como número (ex.: 1250.5). Sem símbolo de moeda.",
        },
        category: {
          type: "string",
          enum: EXPENSE_CATEGORIES,
          description: "material, labor (mão de obra), fees_shipping (taxas, frete, entrega) ou other (outros).",
        },
        payee: nullableString("Loja, fornecedor ou profissional que recebeu; null se ausente."),
        paid_on: dateString("Data do pagamento resolvida para data absoluta; null se não informada."),
      },
    },
    daily_log: {
      type: "object",
      nullable: true,
      description: "Preenchido somente quando event_type = daily_log; caso contrário null.",
      properties: {
        area: { type: "string", description: "Cômodo/área da obra (ex.: 'Cozinha', 'Banheiro social')." },
        progress: { type: "string", description: "O que foi executado." },
        crew: nullableString("Profissionais/equipe presentes; null se não informado."),
      },
    },
    materials_list: materialsListSchema("Preenchido somente quando event_type = materials_list; caso contrário null.", true),
  },
} satisfies ObjectSchema;

const eventsOutputSchema = {
  type: "array",
  items: eventOutputSchema,
  maxItems: MAX_EVENTS_PER_MESSAGE,
  description: "Um evento por assunto acionável distinto da mensagem, na ordem em que aparecem. Vazio se nada for acionável.",
} satisfies ArraySchema;

/** Classifier output (contract of `ExtractionSchema`). */
export const extractionOutputSchema = {
  type: "object",
  properties: {
    transcript_or_summary: {
      type: "string",
      description:
        "Para áudio: transcrição fiel. Para imagem/PDF/documento: descrição objetiva do conteúdo relevante. Para texto: o próprio texto.",
    },
    events: eventsOutputSchema,
  },
} satisfies ObjectSchema;

/** Output of the dedicated spreadsheet/document list extractor (list only). */
export const listOutputSchema = materialsListSchema("Lista de materiais extraída da planilha.", false);
