import { z } from "zod";
import type { TipoMidia } from "@/lib/extraction/schema";
import { tipoDocumento } from "@/lib/materiais/arquivo";

const optionalString = z.string().nullish();

const MediaMessageSchema = z.object({
  mimetype: optionalString,
  caption: optionalString,
  fileName: optionalString,
});

const MessageContentSchema = z.object({
  conversation: optionalString,
  extendedTextMessage: z.object({ text: optionalString }).nullish(),
  audioMessage: MediaMessageSchema.nullish(),
  imageMessage: MediaMessageSchema.nullish(),
  documentMessage: MediaMessageSchema.nullish(),
  documentWithCaptionMessage: z
    .object({ message: z.object({ documentMessage: MediaMessageSchema.nullish() }).nullish() })
    .nullish(),
  /** Presente quando a instância está com "Webhook Base64" habilitado. */
  base64: optionalString,
});

/** Payload do webhook da Evolution API v2. Campos não usados são descartados pelo Zod. */
export const EvolutionWebhookSchema = z.object({
  event: z.string(),
  instance: optionalString,
  data: z.unknown(),
});

export const MessagesUpsertDataSchema = z.object({
  key: z.object({
    remoteJid: z.string(),
    fromMe: z.boolean(),
    id: z.string().min(1),
    participant: optionalString,
  }),
  pushName: optionalString,
  message: MessageContentSchema.nullish(),
});

/** Resposta de `POST /chat/getBase64FromMediaMessage/{instance}`. */
export const MediaBase64ResponseSchema = z.object({
  base64: z.string().min(1),
  mimetype: optionalString,
});

export type ParsedMessage =
  | { kind: "skip"; reason: string }
  | {
      kind: "message";
      /** JID do grupo de origem (`...@g.us`). */
      groupJid: string;
      messageId: string;
      remetente: string;
      tipoMidia: TipoMidia;
      text: string | null;
      /** Nome do arquivo de documentos (PDF/planilha); `null` nos demais tipos. */
      fileName: string | null;
      /**
       * `null` para texto puro. `mimeType` é o mimetype original da mensagem do WhatsApp
       * (`null` se ausente no payload); `inlineBase64` vem preenchido quando o webhook já traz a mídia.
       */
      media: { mimeType: string | null; inlineBase64: string | null } | null;
    };

/** Normaliza o nome do evento: `MESSAGES_UPSERT` e `messages.upsert` são equivalentes. */
export function normalizeEventName(event: string): string {
  return event.trim().toLowerCase().replace(/_/g, ".");
}

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function senderName(pushName: string | null | undefined, participant: string | null | undefined): string {
  const name = nonEmpty(pushName);
  if (name) return name;
  const jid = nonEmpty(participant);
  if (jid) return jid.split("@")[0] ?? jid;
  return "Desconhecido";
}

/**
 * Aplica os filtros do SPEC (evento, apenas grupos, `fromMe`) e extrai conteúdo de uma
 * mensagem `messages.upsert`. Tudo que não é processável vira `skip`. O grupo é
 * resolvido para uma obra depois (ver `resolveObra`).
 *
 * `aceitarProprias`: só para teste local com o número pessoal conectado à Evolution, quando
 * as mensagens de quem testa chegam como `fromMe`. A rota só liga isso em desenvolvimento.
 */
export function parseMessagesUpsert(payload: unknown, { aceitarProprias = false }: { aceitarProprias?: boolean } = {}): ParsedMessage {
  const envelope = EvolutionWebhookSchema.safeParse(payload);
  if (!envelope.success) return { kind: "skip", reason: "invalid_payload" };
  if (normalizeEventName(envelope.data.event) !== "messages.upsert") {
    return { kind: "skip", reason: "irrelevant_event" };
  }

  const parsed = MessagesUpsertDataSchema.safeParse(envelope.data.data);
  if (!parsed.success) return { kind: "skip", reason: "invalid_payload" };
  const { key, pushName, message } = parsed.data;

  if (!key.remoteJid.endsWith("@g.us")) return { kind: "skip", reason: "not_group" };
  if (key.fromMe && !aceitarProprias) return { kind: "skip", reason: "from_me" };
  if (!message) return { kind: "skip", reason: "empty_message" };

  const base = {
    kind: "message" as const,
    groupJid: key.remoteJid,
    messageId: key.id,
    remetente: senderName(pushName, key.participant),
    fileName: null,
  };
  const inlineBase64 = nonEmpty(message.base64);

  if (message.audioMessage) {
    return {
      ...base,
      tipoMidia: "audio",
      text: null,
      media: { mimeType: nonEmpty(message.audioMessage.mimetype), inlineBase64 },
    };
  }

  if (message.imageMessage) {
    return {
      ...base,
      tipoMidia: "imagem",
      text: nonEmpty(message.imageMessage.caption),
      media: { mimeType: nonEmpty(message.imageMessage.mimetype), inlineBase64 },
    };
  }

  const document = message.documentMessage ?? message.documentWithCaptionMessage?.message?.documentMessage;
  if (document) {
    const fileName = nonEmpty(document.fileName);
    // PDF vai ao Gemini; Word (.docx) vira texto; planilhas (.xlsx/.xls/.ods/.csv) viram proposta de lista de materiais.
    const tipo = tipoDocumento(nonEmpty(document.mimetype), fileName);
    if (tipo === null) {
      return { kind: "skip", reason: "unsupported_document" };
    }
    const caption = nonEmpty(document.caption);
    const text = [fileName ? `Arquivo: ${fileName}` : null, caption].filter((part) => part !== null).join("\n");
    return {
      ...base,
      tipoMidia: "documento",
      text: text === "" ? null : text,
      fileName,
      media: { mimeType: tipo.mimeType, inlineBase64 },
    };
  }

  const text = nonEmpty(message.conversation) ?? nonEmpty(message.extendedTextMessage?.text);
  if (text) {
    return { ...base, tipoMidia: "texto", text, media: null };
  }

  return { kind: "skip", reason: "unsupported_message_type" };
}
