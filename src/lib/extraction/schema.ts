import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { CATEGORIAS_GASTO, MAX_EVENTOS_POR_MENSAGEM, TIPOS_EVENTO } from "./constants";

export * from "./constants";

/**
 * Contrato da saída estruturada da IA.
 *
 * Duas representações do mesmo contrato:
 *  - `geminiResponseSchema`: enviado ao Gemini como `responseSchema` (restringe a geração);
 *  - `ExtractionSchema` (Zod): valida a resposta recebida antes de qualquer persistência.
 * `scripts/test-extraction.ts` verifica que ambas declaram os mesmos campos e enums.
 */

const ISO_DATETIME_PREFIX = /^(\d{4}-\d{2}-\d{2})T/;

/** String obrigatória e não vazia. */
const requiredText = z.string().trim().min(1);

/** String opcional: vazio/whitespace vira `null`. */
const optionalText = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.string().trim().nullable(),
);

/** Data `YYYY-MM-DD` opcional. Aceita datetime ISO (usa só a parte da data) e vazio → `null`. */
const optionalIsoDate = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const match = ISO_DATETIME_PREFIX.exec(trimmed);
  return match ? match[1] : trimmed;
}, z.iso.date().nullable());

export const PendenciaSchema = z.object({
  titulo: requiredText,
  responsavel: requiredText,
  prazo_data: optionalIsoDate,
  trava_etapa: z.boolean(),
  etapa_afetada: optionalText,
});

const GastoBaseSchema = z.object({
  descricao: requiredText,
  valor_total: z.number().finite().positive(),
  categoria: z.enum(CATEGORIAS_GASTO),
  fornecedor_ou_recebedor: optionalText,
  data_pagamento: optionalIsoDate,
});

/** Gasto persistido. `itens_sugeridos`: ids de `materiais` que a IA (ou o revisor) ligou ao gasto. */
export const GastoSchema = GastoBaseSchema.extend({
  itens_sugeridos: z.array(z.uuid()).default([]),
});

/** Gasto como sai da IA: `itens_lista` são os números (1..n) da lista de itens pendentes enviada no prompt. */
export const GastoIASchema = GastoBaseSchema.extend({
  itens_lista: z.array(z.number().int().positive()).default([]),
});

const optionalNonNegative = z.preprocess(
  (value) => (value === "" ? null : value),
  z.number().finite().nonnegative().nullable(),
);

/** Item de uma lista de materiais/orçamento. */
export const ItemListaSchema = z.object({
  grupo: optionalText,
  descricao: requiredText,
  unidade: optionalText,
  quantidade: z.preprocess((value) => (value === 0 || value === "" ? null : value), z.number().finite().positive().nullable()),
  preco_unitario: optionalNonNegative,
  valor_total: optionalNonNegative,
  fornecedor: optionalText,
});

/** Lista como sai da IA (pode vir vazia quando o arquivo não é uma lista de materiais). */
export const ListaMateriaisIASchema = z.object({
  titulo: requiredText,
  itens: z.array(ItemListaSchema),
});

/** Lista persistida em `dados_extraidos` de um evento `lista_materiais`. */
export const ListaMateriaisSchema = ListaMateriaisIASchema.extend({
  itens: z.array(ItemListaSchema).min(1),
});

export const DiarioSchema = z.object({
  ambiente: requiredText,
  avanco_realizado: requiredText,
  equipe_presente: optionalText,
});

export type Pendencia = z.infer<typeof PendenciaSchema>;
export type Gasto = z.infer<typeof GastoSchema>;
export type ItemLista = z.infer<typeof ItemListaSchema>;
export type ListaMateriais = z.infer<typeof ListaMateriaisSchema>;
export type Diario = z.infer<typeof DiarioSchema>;

/** Um evento da mensagem, shape bruto (sem regras de consistência entre campos). */
export const EventoIAObjectSchema = z.object({
  tipo_evento: z.enum(TIPOS_EVENTO),
  pendencia: PendenciaSchema.nullable(),
  gasto: GastoIASchema.nullable(),
  diario: DiarioSchema.nullable(),
  lista_materiais: ListaMateriaisIASchema.nullable(),
});

/** Evento validado: o objeto correspondente a `tipo_evento` é obrigatório. */
export const EventoIASchema = EventoIAObjectSchema.superRefine((value, ctx) => {
  if (value[value.tipo_evento] === null) {
    ctx.addIssue({
      code: "custom",
      path: [value.tipo_evento],
      message: `tipo_evento '${value.tipo_evento}' exige o objeto '${value.tipo_evento}' preenchido`,
    });
  }
});

/**
 * Saída da IA para uma mensagem: a transcrição e um evento por assunto acionável.
 * `eventos` vazio = nada acionável (saudação, conversa social…).
 */
export const ExtractionObjectSchema = z.object({
  transcricao_ou_resumo: requiredText,
  eventos: z.array(EventoIASchema),
});
export const ExtractionSchema = ExtractionObjectSchema;

export type EventoIA = z.infer<typeof EventoIASchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

/** Evento acionável pronto para persistência: `dados` carrega apenas o sub-objeto do tipo. */
export type EventoExtraido =
  | { tipo_evento: "pendencia"; dados: Pendencia }
  | { tipo_evento: "gasto"; dados: Gasto }
  | { tipo_evento: "diario"; dados: Diario }
  | { tipo_evento: "lista_materiais"; dados: ListaMateriais };

/**
 * Normaliza os itens de uma lista: calcula o total quando há quantidade × unitário e
 * descarta linhas sem descrição útil. Retorna `null` se não sobrar nenhum item.
 */
export function toListaMateriais(lista: z.infer<typeof ListaMateriaisIASchema>): ListaMateriais | null {
  const itens = lista.itens.map((item) => ({
    ...item,
    valor_total:
      item.valor_total ??
      (item.quantidade !== null && item.preco_unitario !== null
        ? Math.round(item.quantidade * item.preco_unitario * 100) / 100
        : null),
  }));
  return itens.length === 0 ? null : { titulo: lista.titulo, itens };
}

/**
 * Reduz um evento da IA ao sub-objeto do seu tipo. Retorna `null` para listas vazias.
 * `itensPendentes`: ids dos itens enviados numerados no prompt; traduz `gasto.itens_lista` (1..n) em ids.
 * Lança erro se o objeto do tipo estiver ausente (já barrado pelo `superRefine`).
 */
export function toEventoExtraido(extraction: EventoIA, itensPendentes: readonly string[] = []): EventoExtraido | null {
  switch (extraction.tipo_evento) {
    case "pendencia":
      if (extraction.pendencia) return { tipo_evento: "pendencia", dados: extraction.pendencia };
      break;
    case "gasto":
      if (extraction.gasto) {
        const { itens_lista, ...gasto } = extraction.gasto;
        const ids = itens_lista.map((numero) => itensPendentes[numero - 1]).filter((id) => id !== undefined);
        return { tipo_evento: "gasto", dados: { ...gasto, itens_sugeridos: [...new Set(ids)] } };
      }
      break;
    case "diario":
      if (extraction.diario) return { tipo_evento: "diario", dados: extraction.diario };
      break;
    case "lista_materiais":
      if (extraction.lista_materiais) {
        const lista = toListaMateriais(extraction.lista_materiais);
        return lista ? { tipo_evento: "lista_materiais", dados: lista } : null;
      }
      break;
  }
  throw new Error(`Extração inconsistente: objeto '${extraction.tipo_evento}' ausente`);
}

/** Eventos persistíveis de uma mensagem, na ordem em que a IA os devolveu (no máximo `MAX_EVENTOS_POR_MENSAGEM`). */
export function toEventosExtraidos(extraction: Extraction, itensPendentes: readonly string[] = []): EventoExtraido[] {
  return extraction.eventos
    .slice(0, MAX_EVENTOS_POR_MENSAGEM)
    .map((evento) => toEventoExtraido(evento, itensPendentes))
    .filter((evento) => evento !== null);
}

const nullableString = (description: string): Schema => ({
  type: Type.STRING,
  nullable: true,
  description,
});

const dateString = (description: string): Schema => ({
  type: Type.STRING,
  nullable: true,
  description: `${description} Formato YYYY-MM-DD.`,
});

const nullableNumber = (description: string): Schema => ({ type: Type.NUMBER, nullable: true, description });

const ITEM_LISTA_FIELDS = ["grupo", "descricao", "unidade", "quantidade", "preco_unitario", "valor_total", "fornecedor"];

export const geminiItemListaSchema = {
  type: Type.OBJECT,
  properties: {
    grupo: nullableString("Seção/etapa a que o item pertence na planilha (ex.: 'Elétrica', 'Hidráulica'); null se não houver."),
    descricao: { type: Type.STRING, description: "Descrição do material como está na lista (com medidas/modelo)." },
    unidade: nullableString("Unidade (un, m, m², m³, kg, sc, cx, l, pç...); null se ausente."),
    quantidade: nullableNumber("Quantidade como número (1.5 para 1,5); null se ausente."),
    preco_unitario: nullableNumber("Preço unitário em reais como número; null se ausente."),
    valor_total: nullableNumber("Total da linha em reais como número; null se ausente."),
    fornecedor: nullableString("Loja/fornecedor indicado para o item; null se ausente."),
  },
  required: ITEM_LISTA_FIELDS,
  propertyOrdering: ITEM_LISTA_FIELDS,
} satisfies Schema;

function listaMateriaisSchema(description: string, nullable: boolean): Schema {
  return {
    type: Type.OBJECT,
    nullable,
    description,
    properties: {
      titulo: { type: Type.STRING, description: "Nome curto da lista (ex.: 'Materiais elétrica', 'Orçamento Leroy')." },
      itens: {
        type: Type.ARRAY,
        items: geminiItemListaSchema,
        description:
          "Um objeto por material. Ignore linhas de título, cabeçalho, subtotal, total geral e linhas vazias. Vazio se o conteúdo não for uma lista de materiais.",
      },
    },
    required: ["titulo", "itens"],
    propertyOrdering: ["titulo", "itens"],
  };
}

/** Um evento da mensagem no `responseSchema` do Gemini. */
export const geminiEventoSchema = {
  type: Type.OBJECT,
  properties: {
    tipo_evento: {
      type: Type.STRING,
      enum: [...TIPOS_EVENTO],
      description: "Tipo deste evento.",
    },
    pendencia: {
      type: Type.OBJECT,
      nullable: true,
      description: "Preenchido somente quando tipo_evento = pendencia; caso contrário null.",
      properties: {
        titulo: { type: Type.STRING, description: "Ação pendente, curta e imperativa." },
        responsavel: {
          type: Type.STRING,
          description: "Quem deve executar a ação. Use 'Não definido' se não for mencionado.",
        },
        prazo_data: dateString("Prazo resolvido para data absoluta; null se não houver prazo."),
        trava_etapa: {
          type: Type.BOOLEAN,
          description: "true se a pendência bloqueia o início ou a continuidade de outra etapa da obra.",
        },
        etapa_afetada: nullableString("Etapa bloqueada (ex.: 'Elétrica', 'Pintura'); null se não trava."),
      },
      required: ["titulo", "responsavel", "prazo_data", "trava_etapa", "etapa_afetada"],
      propertyOrdering: ["titulo", "responsavel", "prazo_data", "trava_etapa", "etapa_afetada"],
    },
    gasto: {
      type: Type.OBJECT,
      nullable: true,
      description: "Preenchido somente quando tipo_evento = gasto; caso contrário null.",
      properties: {
        descricao: { type: Type.STRING, description: "O que foi pago ou comprado." },
        valor_total: {
          type: Type.NUMBER,
          description: "Valor total em reais como número (ex.: 1250.5). Sem símbolo de moeda.",
        },
        categoria: {
          type: Type.STRING,
          enum: [...CATEGORIAS_GASTO],
          description: "material, mao_de_obra, taxa_frete (taxas, frete, entrega) ou outros.",
        },
        fornecedor_ou_recebedor: nullableString("Loja, fornecedor ou profissional que recebeu; null se ausente."),
        data_pagamento: dateString("Data do pagamento resolvida para data absoluta; null se não informada."),
        itens_lista: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description:
            "Números dos itens da 'Lista de materiais pendentes' que este gasto comprou. Vazio se nenhum corresponde ou se não houver lista.",
        },
      },
      required: ["descricao", "valor_total", "categoria", "fornecedor_ou_recebedor", "data_pagamento", "itens_lista"],
      propertyOrdering: [
        "descricao",
        "valor_total",
        "categoria",
        "fornecedor_ou_recebedor",
        "data_pagamento",
        "itens_lista",
      ],
    },
    diario: {
      type: Type.OBJECT,
      nullable: true,
      description: "Preenchido somente quando tipo_evento = diario; caso contrário null.",
      properties: {
        ambiente: { type: Type.STRING, description: "Cômodo/área da obra (ex.: 'Cozinha', 'Banheiro social')." },
        avanco_realizado: { type: Type.STRING, description: "O que foi executado." },
        equipe_presente: nullableString("Profissionais/equipe presentes; null se não informado."),
      },
      required: ["ambiente", "avanco_realizado", "equipe_presente"],
      propertyOrdering: ["ambiente", "avanco_realizado", "equipe_presente"],
    },
    lista_materiais: listaMateriaisSchema(
      "Preenchido somente quando tipo_evento = lista_materiais; caso contrário null.",
      true,
    ),
  },
  required: ["tipo_evento", "pendencia", "gasto", "diario", "lista_materiais"],
  propertyOrdering: ["tipo_evento", "pendencia", "gasto", "diario", "lista_materiais"],
} satisfies Schema;

export const geminiResponseSchema = {
  type: Type.OBJECT,
  properties: {
    transcricao_ou_resumo: {
      type: Type.STRING,
      description:
        "Para áudio: transcrição fiel. Para imagem/PDF/documento: descrição objetiva do conteúdo relevante. Para texto: o próprio texto.",
    },
    eventos: {
      type: Type.ARRAY,
      items: geminiEventoSchema,
      maxItems: String(MAX_EVENTOS_POR_MENSAGEM),
      description:
        "Um evento por assunto acionável distinto da mensagem, na ordem em que aparecem. Vazio se nada for acionável.",
    },
  },
  required: ["transcricao_ou_resumo", "eventos"],
  propertyOrdering: ["transcricao_ou_resumo", "eventos"],
} satisfies Schema;

/** Schema de saída do extrator dedicado de planilhas (só a lista). */
export const geminiListaResponseSchema = listaMateriaisSchema("Lista de materiais extraída da planilha.", false);
