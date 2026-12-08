import { Type, type GoogleGenAI, type Schema } from "@google/genai";
import { z } from "zod";
import { normalizeText } from "@/lib/materials/match-key";
import { generateJson } from "./extract";

/**
 * Suggests materials list items for an expense, outside classification.
 *
 * Previously the whole list went with every message (up to ~7.7k extra tokens per call).
 * Now: only expenses that may be for materials; a local filter picks the items sharing
 * words with the description; only when there are candidates is there a small AI call.
 */

/** Pending materials list item (not purchased). */
export interface PendingItem {
  id: string;
  description: string;
  quantity: number | null;
  unit: string | null;
}

/** Items read from the database for the local filter (not all of them go to the AI). */
export const MAX_PENDING_ITEMS = 1000;
/** Candidates sent to the AI per expense. */
export const MAX_CANDIDATES = 30;

const STOP_WORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "com", "para", "pra", "por", "em", "no", "na", "nos", "nas",
  "um", "uma", "o", "a", "os", "as", "tipo", "cor", "kit", "un", "und", "unid", "pc", "pcs", "m", "m2", "mm", "cm", "kg", "w", "v", "l",
  "compra", "pagamento", "material", "materiais", "loja",
]);

/** Meaningful words, without accents and without simple plurals ("caixas" → "caixa", "metais" → "metal"). */
export function keywords(text: string): Set<string> {
  const words = normalizeText(text)
    // "2,5mm" and "20A" match "2,5 mm²" and "20 A": number split from the unit.
    .replace(/(\d)(mm|cm|m|a|w|v|kg|l)(?![a-z0-9])/g, "$1 $2")
    .split(/[^a-z0-9/,.x]+/)
    .map((word) => word.replace(/^[.,]+|[.,]+$/g, ""))
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word))
    .map((word) => {
      if (/\d/.test(word) || word.length <= 3) return word;
      if (word.endsWith("ais")) return `${word.slice(0, -3)}al`;
      if (word.endsWith("oes") || word.endsWith("aes")) return `${word.slice(0, -3)}ao`;
      if (word.endsWith("es") && /[rsz]es$/.test(word)) return word.slice(0, -2);
      return word.endsWith("s") ? word.slice(0, -1) : word;
    });
  return new Set(words);
}

/**
 * Items sharing words with the expense description, from most to least similar
 * (words with a number, like "4x2" or "2,5", count double). Empty = don't call the AI.
 */
export function candidatesForExpense(description: string, items: readonly PendingItem[], max = MAX_CANDIDATES): PendingItem[] {
  const expenseWords = keywords(description);
  if (expenseWords.size === 0) return [];
  return items
    .map((item, order) => {
      let score = 0;
      for (const word of keywords(item.description)) {
        if (expenseWords.has(word)) score += /\d/.test(word) ? 2 : 1;
      }
      return { item, score, order };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, max)
    .map(({ item }) => item);
}

function formatItem(item: PendingItem, index: number): string {
  const quantity =
    item.quantity !== null ? ` (${String(item.quantity).replace(".", ",")}${item.unit ? ` ${item.unit}` : ""})` : "";
  return `${index + 1}. ${item.description}${quantity}`;
}

const INSTRUCTION = [
  "Você liga uma compra de uma reforma aos itens previstos na lista de materiais da obra.",
  "Responda os números dos itens que a compra claramente cobre: mesmo material, com medidas e modelo compatíveis.",
  "Na dúvida, não inclua. Se nenhum corresponde, responda items = [].",
].join("\n");

const ResponseSchema = z.object({ items: z.array(z.number().int().positive()) });

const geminiResponse: Schema = {
  type: Type.OBJECT,
  properties: {
    items: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: "Números dos itens que a compra cobre." },
  },
  required: ["items"],
};

export interface SuggestItemsInput {
  ai: GoogleGenAI;
  model: string;
  expense: { description: string; total_amount: number; payee: string | null };
  candidates: readonly PendingItem[];
}

/** Ids of the candidates the purchase covers. Without candidates, doesn't call the AI. */
export async function suggestExpenseItems({ ai, model, expense, candidates }: SuggestItemsInput): Promise<string[]> {
  if (candidates.length === 0) return [];
  const payee = expense.payee ? `, em ${expense.payee}` : "";
  const amount = expense.total_amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const text = [`Compra: ${expense.description} (${amount}${payee})`, "", "Itens previstos:", ...candidates.map(formatItem)].join("\n");

  const response = await generateJson({
    ai,
    model,
    parts: [{ text }],
    systemInstruction: INSTRUCTION,
    responseSchema: geminiResponse,
    zodSchema: ResponseSchema,
    maxOutputTokens: 2048,
    label: "expense items",
  });
  const ids = response.items.map((number) => candidates[number - 1]?.id).filter((id) => id !== undefined);
  return [...new Set(ids)];
}
