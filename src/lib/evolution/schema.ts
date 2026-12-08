import { z } from "zod";
import type { MediaType } from "@/lib/extraction/schema";
import { documentKind } from "@/lib/materials/file-types";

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
  /** Present when the instance has "Webhook Base64" enabled. */
  base64: optionalString,
});

/** Evolution API v2 webhook payload. Unused fields are dropped by Zod. */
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

/** Response of `POST /chat/getBase64FromMediaMessage/{instance}`. */
export const MediaBase64ResponseSchema = z.object({
  base64: z.string().min(1),
  mimetype: optionalString,
});

export type ParsedMessage =
  | { kind: "skip"; reason: string }
  | {
      kind: "message";
      /** JID of the source group (`...@g.us`). */
      groupJid: string;
      messageId: string;
      sender: string;
      mediaType: MediaType;
      text: string | null;
      /** File name for documents (PDF/spreadsheet); `null` for other types. */
      fileName: string | null;
      /**
       * `null` for plain text. `mimeType` is the original mimetype of the WhatsApp message
       * (`null` if missing from the payload); `inlineBase64` is filled when the webhook already carries the media.
       */
      media: { mimeType: string | null; inlineBase64: string | null } | null;
    };

/** Normalizes the event name: `MESSAGES_UPSERT` and `messages.upsert` are equivalent. */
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
 * Applies the SPEC filters (event, groups only, `fromMe`) and extracts the content of a
 * `messages.upsert` message. Anything not processable becomes `skip`. The group is
 * resolved to a project later (see `resolveProject`).
 *
 * `acceptOwn`: only for local testing with the personal number connected to Evolution, when
 * the tester's messages arrive as `fromMe`. The route only turns this on in development.
 */
export function parseMessagesUpsert(payload: unknown, { acceptOwn = false }: { acceptOwn?: boolean } = {}): ParsedMessage {
  const envelope = EvolutionWebhookSchema.safeParse(payload);
  if (!envelope.success) return { kind: "skip", reason: "invalid_payload" };
  if (normalizeEventName(envelope.data.event) !== "messages.upsert") {
    return { kind: "skip", reason: "irrelevant_event" };
  }

  const parsed = MessagesUpsertDataSchema.safeParse(envelope.data.data);
  if (!parsed.success) return { kind: "skip", reason: "invalid_payload" };
  const { key, pushName, message } = parsed.data;

  if (!key.remoteJid.endsWith("@g.us")) return { kind: "skip", reason: "not_group" };
  if (key.fromMe && !acceptOwn) return { kind: "skip", reason: "from_me" };
  if (!message) return { kind: "skip", reason: "empty_message" };

  const base = {
    kind: "message" as const,
    groupJid: key.remoteJid,
    messageId: key.id,
    sender: senderName(pushName, key.participant),
    fileName: null,
  };
  const inlineBase64 = nonEmpty(message.base64);

  if (message.audioMessage) {
    return {
      ...base,
      mediaType: "audio",
      text: null,
      media: { mimeType: nonEmpty(message.audioMessage.mimetype), inlineBase64 },
    };
  }

  if (message.imageMessage) {
    return {
      ...base,
      mediaType: "image",
      text: nonEmpty(message.imageMessage.caption),
      media: { mimeType: nonEmpty(message.imageMessage.mimetype), inlineBase64 },
    };
  }

  const document = message.documentMessage ?? message.documentWithCaptionMessage?.message?.documentMessage;
  if (document) {
    const fileName = nonEmpty(document.fileName);
    // PDF goes to Gemini; Word (.docx) becomes text; spreadsheets (.xlsx/.xls/.ods/.csv) become a materials list proposal.
    const kind = documentKind(nonEmpty(document.mimetype), fileName);
    if (kind === null) {
      return { kind: "skip", reason: "unsupported_document" };
    }
    const caption = nonEmpty(document.caption);
    const text = [fileName ? `Arquivo: ${fileName}` : null, caption].filter((part) => part !== null).join("\n");
    return {
      ...base,
      mediaType: "document",
      text: text === "" ? null : text,
      fileName,
      media: { mimeType: kind.mimeType, inlineBase64 },
    };
  }

  const text = nonEmpty(message.conversation) ?? nonEmpty(message.extendedTextMessage?.text);
  if (text) {
    return { ...base, mediaType: "text", text, media: null };
  }

  return { kind: "skip", reason: "unsupported_message_type" };
}
