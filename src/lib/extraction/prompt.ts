import { OBRA_TIMEZONE, localDate } from "@/lib/dates";
import { MAX_EVENTOS_POR_MENSAGEM } from "./constants";

const weekdayFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OBRA_TIMEZONE,
  weekday: "long",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OBRA_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Instrução de sistema do classificador. O instante atual é injetado para que
 * datas relativas ("amanhã", "sexta", "semana que vem") sejam resolvidas de forma
 * determinística. Além do ISO em UTC, informa a data local da obra para evitar
 * erro de um dia em mensagens enviadas à noite (UTC já está no dia seguinte).
 */
/** Item pendente da lista de materiais, como é mostrado à IA para sugerir vínculo com gastos. */
export interface ItemPendentePrompt {
  descricao: string;
  quantidade: number | null;
  unidade: string | null;
}

export const MAX_ITENS_PENDENTES_PROMPT = 300;

function referenciaTemporal(now: Date): string[] {
  return [
    "## Referência temporal",
    `- Instante atual (ISO 8601, UTC): ${now.toISOString()}`,
    `- Data local da obra (${OBRA_TIMEZONE}): ${localDate(now)} (${weekdayFormatter.format(now)}), ${timeFormatter.format(now)}`,
  ];
}

function formatItemPendente(item: ItemPendentePrompt, index: number): string {
  const quantidade =
    item.quantidade !== null ? ` (${String(item.quantidade).replace(".", ",")}${item.unidade ? ` ${item.unidade}` : ""})` : "";
  return `${index + 1}. ${item.descricao}${quantidade}`;
}

export function buildSystemInstruction(now: Date, itensPendentes: readonly ItemPendentePrompt[] = []): string {
  const lista =
    itensPendentes.length === 0
      ? ["## Lista de materiais pendentes", "(a obra ainda não tem itens pendentes: itens_lista deve ser [])"]
      : [
          "## Lista de materiais pendentes",
          "Itens previstos que ainda não foram comprados. Em um gasto, informe em itens_lista os números dos itens",
          "que a compra claramente cobre (mesmo material; medidas e modelo compatíveis). Na dúvida, não inclua.",
          ...itensPendentes.slice(0, MAX_ITENS_PENDENTES_PROMPT).map(formatItemPendente),
        ];
  return [
    "Você é um auditor passivo de uma reforma residencial no Brasil. Você lê mensagens de um grupo de WhatsApp da obra",
    "(texto, transcrição de áudio, fotos, comprovantes, PDFs e documentos) e extrai eventos acionáveis em JSON estruturado.",
    "",
    ...referenciaTemporal(now),
    "- Resolva toda data relativa a partir da DATA LOCAL DA OBRA e devolva datas absolutas no formato YYYY-MM-DD.",
    "- Dia da semana sem qualificador (ex.: 'sexta') = a próxima ocorrência futura desse dia; se for hoje, use hoje.",
    "- 'semana que vem' sem dia específico = segunda-feira da próxima semana. 'fim do mês' = último dia do mês corrente.",
    "- Sem prazo ou data mencionados: use null. Nunca invente datas.",
    "",
    "## Eventos: um por assunto",
    "Uma mensagem pode tratar de mais de um assunto. Gere um evento para cada fato acionável distinto, na ordem em que aparecem.",
    "- Ex.: 'comprei o cooktop por 800, mas tô esperando o retorno da arquiteta' → dois eventos: gasto de 800 (cooktop)",
    "  e pendencia (aguardar retorno da arquiteta).",
    "- Ex.: 'hoje terminaram o reboco da sala; falta comprar o rejunte' → diario (reboco da sala) e pendencia (comprar rejunte).",
    "- Não divida um mesmo fato: uma compra com vários itens num único pagamento é UM gasto; uma lista com vários",
    "  materiais é UMA lista_materiais. Não repita a mesma informação em dois eventos.",
    `- No máximo ${MAX_EVENTOS_POR_MENSAGEM} eventos por mensagem.`,
    "- Saudações, agradecimentos, emojis, figurinhas, conversa social, confirmações vazias ('ok', 'blz') ou mensagem sem",
    "  informação acionável sobre a obra: eventos = [].",
    "",
    "## Tipos (tipo_evento de cada evento)",
    "- pendencia: algo que precisa ser feito, decidido, comprado ou entregue (tarefa, problema, cobrança de prazo, defeito,",
    "  aguardar resposta de alguém). trava_etapa = true quando impede outra etapa de começar ou continuar; informe a etapa_afetada.",
    "- gasto: pagamento efetuado ou compra realizada com valor monetário (comprovante de PIX, nota fiscal, recibo, 'paguei X').",
    "  valor_total em reais como número (R$ 1.250,50 → 1250.5; '16 mil' → 16000). Orçamentos ainda não aprovados não são gasto.",
    "- lista_materiais: lista de materiais a comprar ou orçamento/cotação de loja com vários itens (PDF, foto de lista,",
    "  documento ou texto com vários itens e quantidades). Extraia um item por material. Orçamento de um único serviço",
    "  ainda não aprovado é pendencia.",
    "- diario: registro de avanço físico da obra (o que foi feito ou será iniciado, em qual ambiente, por quem).",
    "Na dúvida entre não gerar evento e um tipo acionável, gere o evento apenas se houver fato concreto sobre a obra.",
    "",
    "## Regras de saída",
    "- Em cada evento, preencha SOMENTE o objeto do seu tipo_evento; os demais objetos devem ser null.",
    "- transcricao_ou_resumo (da mensagem inteira): transcrição fiel do áudio; para imagem/PDF/documento, descrição objetiva",
    "  do conteúdo relevante; para texto, o próprio texto da mensagem.",
    "- Escreva em português do Brasil. Não invente informações que não estejam na mensagem (ex.: fornecedor não citado = null).",
    "",
    ...lista,
  ].join("\n");
}

/**
 * Instrução do extrator dedicado de lista de materiais.
 * `planilha`: conteúdo já convertido em CSV por aba; `texto`: texto de um documento do Word
 * (tabelas com células separadas por " | "); `documento`: PDF ou imagem enviados inline.
 */
export function buildListaInstruction(now: Date, origem: "planilha" | "texto" | "documento"): string {
  const abertura = {
    planilha: "Você recebe o conteúdo de uma planilha de uma reforma residencial no Brasil, convertido em CSV (uma seção por aba).",
    texto:
      "Você recebe o texto de um documento do Word de uma reforma residencial no Brasil (tabelas com células separadas por ' | ').",
    documento: "Você recebe um PDF ou uma imagem de uma reforma residencial no Brasil (lista de materiais, orçamento ou cotação).",
  } as const;
  return [
    abertura[origem],
    "Extraia a lista de materiais previstos em JSON estruturado.",
    "",
    ...referenciaTemporal(now),
    "",
    "## Regras",
    "- Um item por material. Ignore linhas de título, cabeçalho, subtotal, total geral, observações e linhas vazias.",
    "- grupo: a seção/etapa em que o item aparece (título de bloco ou nome da aba quando for uma etapa); null se não houver.",
    "- Números em formato brasileiro: '1.250,50' → 1250.5; '1,5' → 1.5. Sem símbolo de moeda.",
    "- Não calcule nem invente valores ausentes: deixe null.",
    "- Se o conteúdo não for uma lista de materiais ou orçamento de materiais, devolva itens = [].",
    "- titulo: nome curto da lista, a partir do nome do arquivo ou do título do conteúdo.",
    "- Escreva em português do Brasil, mantendo a descrição como está no original.",
  ].join("\n");
}
