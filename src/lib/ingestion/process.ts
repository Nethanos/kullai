import "server-only";
import { getServiceDb, type Db } from "@/lib/db/client";
import { existsByMessageId, insertEventos, type EventoInserido } from "@/lib/db/eventos";
import { guardarDocumento } from "@/lib/db/documentos";
import { DocxError, docxParaTexto } from "@/lib/documentos/docx";
import { deveGuardar } from "@/lib/documentos/guardar";
import { listItensPendentesParaPrompt } from "@/lib/db/materiais";
import { getAprovacaoAutomatica } from "@/lib/db/obras";
import { extractEvent, type MediaInput } from "@/lib/extraction/extract";
import { getGemini } from "@/lib/extraction/gemini";
import { MAX_ITENS_PENDENTES_PROMPT } from "@/lib/extraction/prompt";
import { toEventosExtraidos, type TipoEventoAcionavel, type TipoMidia } from "@/lib/extraction/schema";
import { baseMime, isDocxMime, isPlanilhaMime } from "@/lib/materiais/arquivo";
import { baixarGoogleSheets, extractGoogleSheetsId } from "@/lib/materiais/google-sheets";
import { importarPlanilha } from "@/lib/materiais/importar";
import { PlanilhaError } from "@/lib/materiais/planilha";
import { aprovarAutomaticamente } from "./aprovacao-automatica";

/** Mensagem normalizada, independente da origem (webhook da Evolution API ou harness local). */
export interface IncomingMessage {
  /** Obra à qual o grupo de origem está vinculado. */
  obraId: string;
  /** Chave de idempotência (`whatsapp_message_id`). */
  messageId: string;
  remetente: string;
  tipoMidia: TipoMidia;
  /** Texto da mensagem ou legenda da mídia. */
  text: string | null;
  /** Nome do arquivo de um documento, quando houver. */
  fileName: string | null;
  /** Carrega a mídia sob demanda: só é chamado depois do teste de duplicidade. */
  loadMedia: (() => Promise<MediaInput>) | null;
}

export type IngestionResult =
  | { status: "duplicate" }
  | { status: "filtered" }
  /** `automaticos`: tipos já aprovados pela configuração da obra (não aparecem na Triagem). */
  | { status: "inserted"; tipos: TipoEventoAcionavel[]; automaticos: TipoEventoAcionavel[] };

type PlanilhaRecebida = { bytes: Uint8Array; csv: boolean; nomeArquivo: string | null };

/** Planilha anexada ou link público do Google Sheets no texto; `null` se a mensagem não traz planilha. */
async function planilhaDaMensagem(message: IncomingMessage, media: MediaInput | null): Promise<PlanilhaRecebida | null> {
  if (media && isPlanilhaMime(media.mimeType)) {
    return {
      bytes: new Uint8Array(Buffer.from(media.base64, "base64")),
      csv: baseMime(media.mimeType).includes("csv"),
      nomeArquivo: message.fileName,
    };
  }
  if (message.tipoMidia !== "texto") return null;
  const sheetsId = extractGoogleSheetsId(message.text);
  if (sheetsId === null) return null;
  const download = await baixarGoogleSheets(sheetsId);
  // Planilha privada ou indisponível: a mensagem segue para a classificação normal (silêncio no grupo).
  return download.ok ? { bytes: download.bytes, csv: false, nomeArquivo: "Google Sheets" } : null;
}

/**
 * Pipeline core compartilhado por `/api/webhook/whatsapp` e `/api/harness/simulate`:
 * idempotência → mídia → (planilha → extrator de lista | classificador Gemini + Zod) → filtro → persistência
 * → aprovação automática (tipos escolhidos nas configurações da obra).
 * Usa a service role (não há usuário logado na ingestão).
 * Nunca responde no WhatsApp (regra de silêncio).
 */
export async function processIncomingMessage(
  message: IncomingMessage,
  now: Date = new Date(),
): Promise<IngestionResult> {
  // Evita custo de mídia/Gemini em retentativas do webhook. A unicidade real é garantida pelo banco.
  const db = getServiceDb();
  if (await existsByMessageId(db, message.messageId)) {
    return { status: "duplicate" };
  }

  const media = message.loadMedia ? await message.loadMedia() : null;
  const caption = message.text?.trim() ?? "";

  // PDF, Word e planilha ficam na aba Documentos mesmo que não gerem evento. Antes da IA:
  // se algo falhar depois, a retentativa sobrescreve o mesmo arquivo.
  if (media && message.tipoMidia === "documento") await guardarMidia(db, message, media);

  const planilha = await planilhaDaMensagem(message, media);
  if (planilha) {
    let importada;
    try {
      importada = await importarPlanilha({ ...planilha, now });
    } catch (error) {
      if (error instanceof PlanilhaError) {
        console.warn(`[ingestão] planilha ignorada (${error.motivo}): ${error.message}`);
        return { status: "filtered" };
      }
      throw error;
    }
    if (importada === null) return { status: "filtered" };
    const inseridos = await insertEventos(db, {
      obraId: message.obraId,
      whatsappMessageId: message.messageId,
      remetente: message.remetente,
      tipoMidia: message.tipoMidia,
      eventos: [{ tipo_evento: "lista_materiais", dados: importada.lista }],
      textoOriginalOuTranscricao: caption === "" ? importada.resumo : `${importada.resumo}\n\n${caption}`,
    });
    return concluir(db, message.obraId, inseridos);
  }

  // Word: o Gemini não lê .docx; o texto extraído vai ao classificador junto com a legenda.
  let text = message.text;
  let mediaParaIA = media;
  if (media && isDocxMime(media.mimeType)) {
    let documento;
    try {
      documento = docxParaTexto(new Uint8Array(Buffer.from(media.base64, "base64")));
    } catch (error) {
      if (error instanceof DocxError) {
        console.warn(`[ingestão] documento ignorado (${error.motivo}): ${error.message}`);
        return { status: "filtered" };
      }
      throw error;
    }
    const aviso = documento.cortado ? "\n[documento longo: só o início foi incluído]" : "";
    text = [caption, `Conteúdo do documento:\n${documento.texto}${aviso}`].filter((parte) => parte !== "").join("\n\n");
    mediaParaIA = null;
  }

  const itensPendentes = await listItensPendentesParaPrompt(db, message.obraId, MAX_ITENS_PENDENTES_PROMPT);
  const { ai, model } = getGemini();
  const extraction = await extractEvent({ ai, model, text, media: mediaParaIA, now, itensPendentes });

  const eventos = toEventosExtraidos(
    extraction,
    itensPendentes.map((item) => item.id),
  );
  if (eventos.length === 0) {
    return { status: "filtered" };
  }
  // Foto só é guardada quando virou evento (nota, comprovante); documentos já foram guardados.
  if (media && message.tipoMidia === "imagem") await guardarMidia(db, message, media);

  const textoOriginalOuTranscricao =
    message.tipoMidia === "texto"
      ? caption
      : caption === ""
        ? extraction.transcricao_ou_resumo
        : `${extraction.transcricao_ou_resumo}\n\nLegenda: ${caption}`;

  const inseridos = await insertEventos(db, {
    obraId: message.obraId,
    whatsappMessageId: message.messageId,
    remetente: message.remetente,
    tipoMidia: message.tipoMidia,
    eventos,
    textoOriginalOuTranscricao,
  });

  return concluir(db, message.obraId, inseridos);
}

/** Aprova o que a obra marcou como automático; o resto fica na Triagem. */
async function concluir(db: Db, obraId: string, inseridos: readonly EventoInserido[]): Promise<IngestionResult> {
  // Nada inserido agora: a mensagem já existia (retentativa do webhook).
  if (inseridos.length === 0) return { status: "duplicate" };
  const automaticos = await aprovarAutomaticamente(db, obraId, inseridos, await getAprovacaoAutomatica(db, obraId));
  return { status: "inserted", tipos: inseridos.map(({ evento }) => evento.tipo_evento), automaticos };
}

/** Guarda o arquivo da mensagem como documento da obra, se o tipo de mídia for guardável. */
async function guardarMidia(db: Db, message: IncomingMessage, media: MediaInput): Promise<void> {
  if (!deveGuardar(message.tipoMidia, true)) return;
  await guardarDocumento(
    db,
    {
      obraId: message.obraId,
      whatsappMessageId: message.messageId,
      remetente: message.remetente,
      tipoMidia: message.tipoMidia,
      nomeArquivo: message.fileName,
      mimeType: media.mimeType,
      bytes: new Uint8Array(Buffer.from(media.base64, "base64")),
    },
    { sobrescrever: true },
  );
}
