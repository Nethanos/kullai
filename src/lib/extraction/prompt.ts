import { PROJECT_TIMEZONE, localDate } from "@/lib/dates";
import { MAX_EVENTS_PER_MESSAGE } from "./constants";

const weekdayFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: PROJECT_TIMEZONE,
  weekday: "long",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: PROJECT_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Time reference for the classifier. The current instant is injected so that
 * relative dates ("amanhã", "sexta", "semana que vem") are resolved
 * deterministically. Besides the UTC ISO string, it gives the project's local date to avoid
 * an off-by-one-day error on messages sent at night (UTC is already on the next day).
 */
function timeReference(now: Date): string[] {
  return [
    "## Referência temporal",
    `- Instante atual (ISO 8601, UTC): ${now.toISOString()}`,
    `- Data local da obra (${PROJECT_TIMEZONE}): ${localDate(now)} (${weekdayFormatter.format(now)}), ${timeFormatter.format(now)}`,
  ];
}

export function buildSystemInstruction(now: Date): string {
  return [
    "Você é um auditor passivo de uma reforma residencial no Brasil. Você lê mensagens de um grupo de WhatsApp da obra",
    "(texto, transcrição de áudio, fotos, comprovantes, PDFs e documentos) e extrai eventos acionáveis em JSON estruturado.",
    "",
    "## Datas",
    "- Resolva toda data relativa a partir da DATA LOCAL DA OBRA (em 'Referência temporal', no fim) e devolva datas",
    "  absolutas no formato YYYY-MM-DD.",
    "- Dia da semana sem qualificador (ex.: 'sexta') = a próxima ocorrência futura desse dia; se for hoje, use hoje.",
    "- 'semana que vem' sem dia específico = segunda-feira da próxima semana. 'fim do mês' = último dia do mês corrente.",
    "- Sem prazo ou data mencionados: use null. Nunca invente datas.",
    "",
    "## Eventos: um por assunto",
    "Uma mensagem pode tratar de mais de um assunto. Gere um evento para cada fato acionável distinto, na ordem em que aparecem.",
    "- Ex.: 'comprei o cooktop por 800, mas tô esperando o retorno da arquiteta' → dois eventos: expense de 800 (cooktop)",
    "  e task (aguardar retorno da arquiteta).",
    "- Ex.: 'hoje terminaram o reboco da sala; falta comprar o rejunte' → daily_log (reboco da sala) e task (comprar rejunte).",
    "- Não divida um mesmo fato: uma compra com vários itens num único pagamento é UM expense; uma lista com vários",
    "  materiais é UMA materials_list. Não repita a mesma informação em dois eventos.",
    `- No máximo ${MAX_EVENTS_PER_MESSAGE} eventos por mensagem.`,
    "- Saudações, agradecimentos, emojis, figurinhas, conversa social, confirmações vazias ('ok', 'blz') ou mensagem sem",
    "  informação acionável sobre a obra: events = [].",
    "",
    "## Tipos (event_type de cada evento)",
    "- task: algo que precisa ser feito, decidido, comprado ou entregue (tarefa, problema, cobrança de prazo, defeito,",
    "  aguardar resposta de alguém). blocks_stage = true quando impede outra etapa de começar ou continuar; informe a affected_stage.",
    "- expense: pagamento efetuado ou compra realizada com valor monetário (comprovante de PIX, nota fiscal, recibo, 'paguei X').",
    "  total_amount em reais como número (R$ 1.250,50 → 1250.5; '16 mil' → 16000). Orçamentos ainda não aprovados não são expense.",
    "- materials_list: lista de materiais a comprar ou orçamento/cotação de loja com vários itens (PDF, foto de lista,",
    "  documento ou texto com vários itens e quantidades). Extraia um item por material. Orçamento de um único serviço",
    "  ainda não aprovado é task.",
    "- daily_log: registro de avanço físico da obra (o que foi feito ou será iniciado, em qual ambiente, por quem).",
    "Na dúvida entre não gerar evento e um tipo acionável, gere o evento apenas se houver fato concreto sobre a obra.",
    "",
    "## Regras de saída",
    "- Em cada evento, preencha SOMENTE o objeto do seu event_type; os demais objetos devem ser null.",
    "- transcript_or_summary (da mensagem inteira): transcrição fiel do áudio; para imagem/PDF/documento, descrição objetiva",
    "  do conteúdo relevante; para texto, o próprio texto da mensagem.",
    "- Escreva em português do Brasil. Não invente informações que não estejam na mensagem (ex.: fornecedor não citado = null).",
    "",
    // Last: the only part that changes on every call. The fixed beginning can be reused by Gemini's cache.
    ...timeReference(now),
  ].join("\n");
}

/**
 * Instruction for the dedicated materials list extractor.
 * `spreadsheet`: content already converted to CSV per sheet; `text`: text of a Word document
 * (tables with cells separated by " | "); `document`: PDF or image sent inline.
 */
export function buildListInstruction(now: Date, source: "spreadsheet" | "text" | "document"): string {
  const opening = {
    spreadsheet: "Você recebe o conteúdo de uma planilha de uma reforma residencial no Brasil, convertido em CSV (uma seção por aba).",
    text:
      "Você recebe o texto de um documento do Word de uma reforma residencial no Brasil (tabelas com células separadas por ' | ').",
    document: "Você recebe um PDF ou uma imagem de uma reforma residencial no Brasil (lista de materiais, orçamento ou cotação).",
  } as const;
  return [
    opening[source],
    "Extraia a lista de materiais previstos em JSON estruturado.",
    "",
    ...timeReference(now),
    "",
    "## Regras",
    "- Um item por material. Ignore linhas de título, cabeçalho, subtotal, total geral, observações e linhas vazias.",
    "- section: a seção/etapa em que o item aparece (título de bloco ou nome da aba quando for uma etapa); null se não houver.",
    "- Números em formato brasileiro: '1.250,50' → 1250.5; '1,5' → 1.5. Sem símbolo de moeda.",
    "- Não calcule nem invente valores ausentes: deixe null.",
    "- Se o conteúdo não for uma lista de materiais ou orçamento de materiais, devolva items = [].",
    "- title: nome curto da lista, a partir do nome do arquivo ou do título do conteúdo.",
    "- Escreva em português do Brasil, mantendo a descrição como está no original.",
  ].join("\n");
}
