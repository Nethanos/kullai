import { Type, type GoogleGenAI, type Schema } from "@google/genai";
import { z } from "zod";
import { normalizarTexto } from "@/lib/materiais/chave";
import { generateJson } from "./extract";

/**
 * Sugestão de itens da lista de materiais para um gasto, fora da classificação.
 *
 * Antes a lista inteira ia em toda mensagem (até ~7,7 mil tokens a mais por chamada).
 * Agora: só gastos que podem ser de material; um filtro local escolhe os itens com
 * palavras em comum com a descrição; só com candidatos há uma chamada pequena à IA.
 */

/** Item pendente da lista de materiais (não comprado). */
export interface ItemPendente {
  id: string;
  descricao: string;
  quantidade: number | null;
  unidade: string | null;
}

/** Itens lidos do banco para o filtro local (não vão todos à IA). */
export const MAX_ITENS_PENDENTES = 1000;
/** Candidatos enviados à IA por gasto. */
export const MAX_CANDIDATOS = 30;

const PALAVRAS_VAZIAS = new Set([
  "de", "da", "do", "das", "dos", "e", "com", "para", "pra", "por", "em", "no", "na", "nos", "nas",
  "um", "uma", "o", "a", "os", "as", "tipo", "cor", "kit", "un", "und", "unid", "pc", "pcs", "m", "m2", "mm", "cm", "kg", "w", "v", "l",
  "compra", "pagamento", "material", "materiais", "loja",
]);

/** Palavras significativas, sem acento e sem plural simples ("caixas" → "caixa", "metais" → "metal"). */
export function palavrasChave(texto: string): Set<string> {
  const palavras = normalizarTexto(texto)
    // "2,5mm" e "20A" casam com "2,5 mm²" e "20 A": número separado da unidade.
    .replace(/(\d)(mm|cm|m|a|w|v|kg|l)(?![a-z0-9])/g, "$1 $2")
    .split(/[^a-z0-9/,.x]+/)
    .map((palavra) => palavra.replace(/^[.,]+|[.,]+$/g, ""))
    .filter((palavra) => palavra.length >= 2 && !PALAVRAS_VAZIAS.has(palavra))
    .map((palavra) => {
      if (/\d/.test(palavra) || palavra.length <= 3) return palavra;
      if (palavra.endsWith("ais")) return `${palavra.slice(0, -3)}al`;
      if (palavra.endsWith("oes") || palavra.endsWith("aes")) return `${palavra.slice(0, -3)}ao`;
      if (palavra.endsWith("es") && /[rsz]es$/.test(palavra)) return palavra.slice(0, -2);
      return palavra.endsWith("s") ? palavra.slice(0, -1) : palavra;
    });
  return new Set(palavras);
}

/**
 * Itens com palavras em comum com a descrição do gasto, do mais parecido ao menos
 * (palavras com número, como "4x2" ou "2,5", contam em dobro). Vazio = não chama a IA.
 */
export function candidatosParaGasto(descricao: string, itens: readonly ItemPendente[], max = MAX_CANDIDATOS): ItemPendente[] {
  const doGasto = palavrasChave(descricao);
  if (doGasto.size === 0) return [];
  return itens
    .map((item, ordem) => {
      let pontos = 0;
      for (const palavra of palavrasChave(item.descricao)) {
        if (doGasto.has(palavra)) pontos += /\d/.test(palavra) ? 2 : 1;
      }
      return { item, pontos, ordem };
    })
    .filter(({ pontos }) => pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .slice(0, max)
    .map(({ item }) => item);
}

function formatarItem(item: ItemPendente, indice: number): string {
  const quantidade =
    item.quantidade !== null ? ` (${String(item.quantidade).replace(".", ",")}${item.unidade ? ` ${item.unidade}` : ""})` : "";
  return `${indice + 1}. ${item.descricao}${quantidade}`;
}

const INSTRUCAO = [
  "Você liga uma compra de uma reforma aos itens previstos na lista de materiais da obra.",
  "Responda os números dos itens que a compra claramente cobre: mesmo material, com medidas e modelo compatíveis.",
  "Na dúvida, não inclua. Se nenhum corresponde, responda itens = [].",
].join("\n");

const RespostaSchema = z.object({ itens: z.array(z.number().int().positive()) });

const respostaGemini: Schema = {
  type: Type.OBJECT,
  properties: {
    itens: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: "Números dos itens que a compra cobre." },
  },
  required: ["itens"],
};

export interface SugerirItensInput {
  ai: GoogleGenAI;
  model: string;
  gasto: { descricao: string; valor_total: number; fornecedor_ou_recebedor: string | null };
  candidatos: readonly ItemPendente[];
}

/** Ids dos candidatos que a compra cobre. Sem candidatos, não chama a IA. */
export async function sugerirItensDoGasto({ ai, model, gasto, candidatos }: SugerirItensInput): Promise<string[]> {
  if (candidatos.length === 0) return [];
  const fornecedor = gasto.fornecedor_ou_recebedor ? `, em ${gasto.fornecedor_ou_recebedor}` : "";
  const valor = gasto.valor_total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const texto = [`Compra: ${gasto.descricao} (${valor}${fornecedor})`, "", "Itens previstos:", ...candidatos.map(formatarItem)].join("\n");

  const resposta = await generateJson({
    ai,
    model,
    parts: [{ text: texto }],
    systemInstruction: INSTRUCAO,
    responseSchema: respostaGemini,
    zodSchema: RespostaSchema,
    maxOutputTokens: 2048,
    rotulo: "itens do gasto",
  });
  const ids = resposta.itens.map((numero) => candidatos[numero - 1]?.id).filter((id) => id !== undefined);
  return [...new Set(ids)];
}
