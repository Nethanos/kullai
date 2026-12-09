import "server-only";
import { aiUsageSink } from "@/lib/db/ai-usage";
import { getServiceDb, type Db } from "@/lib/db/client";
import { existsByMessageId, insertEvents, type InsertedEvent } from "@/lib/db/events";
import { storeDocument } from "@/lib/db/documents";
import { DocxError, docxToText } from "@/lib/documents/docx";
import { shouldStore } from "@/lib/documents/storage";
import { listPendingItems } from "@/lib/db/materials";
import { getAutoApproveTypes } from "@/lib/db/projects";
import { UnsupportedMediaError, extractEvent, type MediaInput } from "@/lib/extraction/extract";
import { withUsageSink } from "@/lib/extraction/usage";
import { getAiModels } from "@/lib/extraction/models";
import { MAX_PENDING_ITEMS, candidatesForExpense, suggestExpenseItems, type PendingItem } from "@/lib/extraction/expense-items";
import { toExtractedEvents, type ExtractedEvent, type ActionableEventType, type Extraction, type MediaType } from "@/lib/extraction/schema";
import { baseMime, isDocxMime, isSpreadsheetMime } from "@/lib/materials/file-types";
import { downloadGoogleSheets, extractGoogleSheetsId } from "@/lib/materials/google-sheets";
import { importSpreadsheet } from "@/lib/materials/import";
import { SpreadsheetError } from "@/lib/materials/spreadsheet";
import { autoApprove } from "./auto-approval";

/** Normalized message, independent of the source (Evolution API webhook or local harness). */
export interface IncomingMessage {
  /** Project the source group is linked to. */
  projectId: string;
  /** Idempotency key (`whatsapp_message_id`). */
  messageId: string;
  sender: string;
  mediaType: MediaType;
  /** Message text or media caption. */
  text: string | null;
  /** File name of a document, when present. */
  fileName: string | null;
  /** Loads the media on demand: only called after the duplicate check. */
  loadMedia: (() => Promise<MediaInput>) | null;
}

export type IngestionResult =
  | { status: "duplicate" }
  | { status: "filtered" }
  /** `autoApproved`: types already approved by the project's settings (they don't show up in Triage). */
  | { status: "inserted"; types: ActionableEventType[]; autoApproved: ActionableEventType[] };

type ReceivedSpreadsheet = { bytes: Uint8Array; csv: boolean; fileName: string | null };

/** Attached spreadsheet or public Google Sheets link in the text; `null` if the message carries no spreadsheet. */
async function spreadsheetFromMessage(message: IncomingMessage, media: MediaInput | null): Promise<ReceivedSpreadsheet | null> {
  if (media && isSpreadsheetMime(media.mimeType)) {
    return {
      bytes: new Uint8Array(Buffer.from(media.base64, "base64")),
      csv: baseMime(media.mimeType).includes("csv"),
      fileName: message.fileName,
    };
  }
  if (message.mediaType !== "text") return null;
  const sheetsId = extractGoogleSheetsId(message.text);
  if (sheetsId === null) return null;
  const download = await downloadGoogleSheets(sheetsId);
  // Private or unavailable spreadsheet: the message goes on to normal classification (silence in the group).
  return download.ok ? { bytes: download.bytes, csv: false, fileName: "Google Sheets" } : null;
}

/**
 * Core pipeline shared by `/api/webhook/whatsapp` and `/api/harness/simulate`:
 * idempotency → media → (spreadsheet → list extractor | AI classifier + Zod) → filter → persistence
 * → auto-approval (types chosen in the project's settings).
 * Uses the service role (there is no logged-in user during ingestion).
 * Never replies on WhatsApp (silence rule).
 */
export async function processIncomingMessage(
  message: IncomingMessage,
  now: Date = new Date(),
): Promise<IngestionResult> {
  // Avoids media/AI cost on webhook retries. Real uniqueness is guaranteed by the database.
  const db = getServiceDb();
  if (await existsByMessageId(db, message.messageId)) {
    return { status: "duplicate" };
  }
  // Every model call of this message (even ignored messages) is stored in `ai_usage`.
  const sink = aiUsageSink(db, {
    projectId: message.projectId,
    messageId: message.messageId,
    source: "whatsapp",
    mediaType: message.mediaType,
  });
  return withUsageSink(sink, () => processNewMessage(db, message, now));
}

async function processNewMessage(db: Db, message: IncomingMessage, now: Date): Promise<IngestionResult> {

  const media = message.loadMedia ? await message.loadMedia() : null;
  const caption = message.text?.trim() ?? "";

  // PDF, Word and spreadsheets stay in the Documents tab even if they produce no event. Before the AI:
  // if something fails later, the retry overwrites the same file.
  if (media && message.mediaType === "document") await storeMedia(db, message, media);

  const spreadsheet = await spreadsheetFromMessage(message, media);
  if (spreadsheet) {
    let imported;
    try {
      imported = await importSpreadsheet({ ...spreadsheet, now });
    } catch (error) {
      if (error instanceof SpreadsheetError) {
        console.warn(`[ingestion] spreadsheet ignored (${error.reason}): ${error.message}`);
        return { status: "filtered" };
      }
      throw error;
    }
    if (imported === null) return { status: "filtered" };
    const inserted = await insertEvents(db, {
      projectId: message.projectId,
      whatsappMessageId: message.messageId,
      sender: message.sender,
      mediaType: message.mediaType,
      events: [{ event_type: "materials_list", data: imported.list }],
      originalText: caption === "" ? imported.summary : `${imported.summary}\n\n${caption}`,
    });
    return finish(db, message.projectId, inserted);
  }

  // Word: the models don't read .docx; the extracted text goes to the classifier along with the caption.
  let text = message.text;
  let mediaForAI = media;
  if (media && isDocxMime(media.mimeType)) {
    let document;
    try {
      document = docxToText(new Uint8Array(Buffer.from(media.base64, "base64")));
    } catch (error) {
      if (error instanceof DocxError) {
        console.warn(`[ingestion] document ignored (${error.reason}): ${error.message}`);
        return { status: "filtered" };
      }
      throw error;
    }
    const notice = document.truncated ? "\n[documento longo: só o início foi incluído]" : "";
    text = [caption, `Conteúdo do documento:\n${document.text}${notice}`].filter((part) => part !== "").join("\n\n");
    mediaForAI = null;
  }

  let extraction: Extraction;
  try {
    extraction = await extractEvent({ ai: getAiModels(), text, media: mediaForAI, now });
  } catch (error) {
    // The configured model can't read this media: a retry would fail the same way.
    if (error instanceof UnsupportedMediaError) {
      console.warn(`[ingestion] media ignored: ${error.message}`);
      return { status: "filtered" };
    }
    throw error;
  }

  const extracted = toExtractedEvents(extraction);
  if (extracted.length === 0) {
    return { status: "filtered" };
  }
  const events = await withSuggestedItems(db, message.projectId, extracted);
  // A photo is only stored when it became an event (invoice, receipt); documents were already stored.
  if (media && message.mediaType === "image") await storeMedia(db, message, media);

  const originalText =
    message.mediaType === "text"
      ? caption
      : caption === ""
        ? extraction.transcript_or_summary
        : `${extraction.transcript_or_summary}\n\nLegenda: ${caption}`;

  const inserted = await insertEvents(db, {
    projectId: message.projectId,
    whatsappMessageId: message.messageId,
    sender: message.sender,
    mediaType: message.mediaType,
    events,
    originalText,
  });

  return finish(db, message.projectId, inserted);
}

/** Approves what the project marked as automatic; the rest stays in Triage. */
async function finish(db: Db, projectId: string, inserted: readonly InsertedEvent[]): Promise<IngestionResult> {
  // Nothing inserted now: the message already existed (webhook retry).
  if (inserted.length === 0) return { status: "duplicate" };
  const autoApproved = await autoApprove(db, projectId, inserted, await getAutoApproveTypes(db, projectId));
  return { status: "inserted", types: inserted.map(({ event }) => event.event_type), autoApproved };
}

/** Stores the message's file as a project document, if the media type is storable. */
async function storeMedia(db: Db, message: IncomingMessage, media: MediaInput): Promise<void> {
  if (!shouldStore(message.mediaType, true)) return;
  await storeDocument(
    db,
    {
      projectId: message.projectId,
      whatsappMessageId: message.messageId,
      sender: message.sender,
      mediaType: message.mediaType,
      fileName: message.fileName,
      mimeType: media.mimeType,
      bytes: new Uint8Array(Buffer.from(media.base64, "base64")),
    },
    { overwrite: true },
  );
}

/** Expenses that may have purchased list items (labor and fees don't). */
const mayHaveItems = (event: ExtractedEvent) =>
  event.event_type === "expense" && (event.data.category === "material" || event.data.category === "other");

/**
 * Suggests materials list items for the message's expenses. The list is only read
 * if there is a material expense, and the AI is only called when the local filter finds
 * candidates. A failure here doesn't lose the expense: it goes to Triage without a suggestion.
 */
async function withSuggestedItems(db: Db, projectId: string, events: ExtractedEvent[]): Promise<ExtractedEvent[]> {
  if (!events.some(mayHaveItems)) return events;
  let pending: PendingItem[];
  try {
    pending = await listPendingItems(db, projectId, MAX_PENDING_ITEMS);
  } catch (error) {
    console.warn("[ingestion] pending items unavailable; expense continues without suggestion", error);
    return events;
  }
  if (pending.length === 0) return events;

  const ai = getAiModels();
  return Promise.all(
    events.map(async (event) => {
      if (event.event_type !== "expense" || !mayHaveItems(event)) return event;
      const candidates = candidatesForExpense(event.data.description, pending);
      if (candidates.length === 0) return event;
      try {
        const items = await suggestExpenseItems({ ai, expense: event.data, candidates });
        return { ...event, data: { ...event.data, suggested_material_ids: items } };
      } catch (error) {
        console.warn("[ingestion] item suggestion failed; expense continues without suggestion", error);
        return event;
      }
    }),
  );
}
