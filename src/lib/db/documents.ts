import "server-only";
import { z } from "zod";
import { EVENT_TYPES, type ActionableEventType } from "@/lib/extraction/constants";
import { DOCUMENTS_BUCKET, documentPath, cleanFileName, type StoredMediaType } from "@/lib/documents/storage";
import type { Db } from "./client";
import { dbFail } from "./events";

/**
 * Repository for `documents` + files in the private bucket. Ingestion writes with the
 * service role; the UI reads with the user client (RLS on table and bucket).
 */

export interface NewDocument {
  projectId: string;
  /** Same key as the message's events (`app:<uuid>` for imports through the app). */
  whatsappMessageId: string;
  sender: string;
  mediaType: StoredMediaType;
  fileName: string | null;
  mimeType: string;
  bytes: Uint8Array;
}

/**
 * Uploads the file and records the document. Idempotent per message: the retry
 * overwrites the same path (only the service role can) and does not duplicate the record.
 */
export async function storeDocument(db: Db, document: NewDocument, { overwrite }: { overwrite: boolean }): Promise<void> {
  const fileName = cleanFileName(document.fileName);
  const storagePath = documentPath(document.projectId, document.whatsappMessageId, fileName, document.mimeType);

  const upload = await db.storage.from(DOCUMENTS_BUCKET).upload(storagePath, document.bytes, {
    contentType: document.mimeType,
    upsert: overwrite,
  });
  if (upload.error) dbFail("storeDocument (file)", upload.error);

  const { error } = await db.from("documents").upsert(
    {
      project_id: document.projectId,
      whatsapp_message_id: document.whatsappMessageId,
      sender: document.sender,
      media_type: document.mediaType,
      file_name: fileName,
      mime_type: document.mimeType,
      size_bytes: document.bytes.byteLength,
      storage_path: storagePath,
    },
    { onConflict: "whatsapp_message_id", ignoreDuplicates: true },
  );
  if (error) dbFail("storeDocument (record)", error);
}

// ---------------------------------------------------------------------------
// Reads (UI)
// ---------------------------------------------------------------------------

const DocumentRowSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  created_at: z.string(),
  whatsapp_message_id: z.string(),
  sender: z.string(),
  media_type: z.enum(["image", "document"]),
  file_name: z.string().nullable(),
  mime_type: z.string(),
  size_bytes: z.number(),
  storage_path: z.string(),
});
export type DocumentRow = z.infer<typeof DocumentRowSchema>;

const DOCUMENT_COLUMNS =
  "id, project_id, created_at, whatsapp_message_id, sender, media_type, file_name, mime_type, size_bytes, storage_path";

function parseDocuments(rows: readonly unknown[]): DocumentRow[] {
  return rows.flatMap((row) => {
    const parsed = DocumentRowSchema.safeParse(row);
    if (!parsed.success) console.error("[documents] row outside the contract omitted", z.prettifyError(parsed.error));
    return parsed.success ? [parsed.data] : [];
  });
}

/** What each document produced, for the list: "Gasto R$ 800,00", "Pendência: …". */
export interface DocumentEvent {
  type: ActionableEventType;
  status: "pending_review" | "approved";
  /** Short text: expense description, task title, daily log area, list title. */
  text: string;
  amount: number | null;
}

export type DocumentWithEvents = DocumentRow & { events: DocumentEvent[] };

const EventSummarySchema = z.object({
  whatsapp_message_id: z.string(),
  event_type: z.enum(EVENT_TYPES),
  status: z.enum(["pending_review", "approved"]),
  extracted_data: z.object({
    description: z.string().optional(),
    title: z.string().optional(),
    area: z.string().optional(),
    total_amount: z.number().optional(),
  }),
});

export async function listDocuments(db: Db, projectId: string): Promise<DocumentWithEvents[]> {
  const { data, error } = await db
    .from("documents")
    .select(DOCUMENT_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) dbFail("listDocuments", error);
  const documents = parseDocuments(data);
  if (documents.length === 0) return [];

  const events = await db
    .from("project_events")
    .select("whatsapp_message_id, event_type, status, extracted_data")
    .eq("project_id", projectId)
    .in("status", ["pending_review", "approved"])
    .in(
      "whatsapp_message_id",
      documents.map((document) => document.whatsapp_message_id),
    )
    .order("part", { ascending: true });
  if (events.error) dbFail("listDocuments (events)", events.error);

  const byMessage = new Map<string, DocumentEvent[]>();
  for (const row of events.data) {
    const parsed = EventSummarySchema.safeParse(row);
    if (!parsed.success) continue;
    const { whatsapp_message_id, event_type, status, extracted_data: data } = parsed.data;
    const event: DocumentEvent = {
      type: event_type,
      status,
      text: data.description ?? data.title ?? data.area ?? "",
      amount: event_type === "expense" ? (data.total_amount ?? null) : null,
    };
    byMessage.set(whatsapp_message_id, [...(byMessage.get(whatsapp_message_id) ?? []), event]);
  }
  return documents.map((document) => ({ ...document, events: byMessage.get(document.whatsapp_message_id) ?? [] }));
}

/** Document per message, for the "Ver arquivo" link in Triage and Finance. */
export async function documentsByMessage(
  db: Db,
  projectId: string,
  messageIds: readonly string[],
): Promise<Readonly<Record<string, string>>> {
  if (messageIds.length === 0) return {};
  const { data, error } = await db
    .from("documents")
    .select("id, whatsapp_message_id")
    .eq("project_id", projectId)
    .in("whatsapp_message_id", [...new Set(messageIds)]);
  if (error) dbFail("documentsByMessage", error);
  return Object.fromEntries(data.map((row) => [row.whatsapp_message_id, row.id]));
}

/**
 * Temporary link to open the file (bucket RLS checks the project). `null` if the
 * document does not exist for this user.
 */
export async function documentLink(db: Db, projectId: string, id: string): Promise<string | null> {
  const { data, error } = await db
    .from("documents")
    .select(DOCUMENT_COLUMNS)
    .eq("id", id)
    .eq("project_id", projectId)
    .limit(1);
  if (error) dbFail("documentLink", error);
  const document = parseDocuments(data)[0];
  if (!document) return null;

  // PDF and image open in the browser; Word and spreadsheet download with the original name.
  const opensInBrowser = document.media_type === "image" || document.mime_type.startsWith("application/pdf");
  const signed = await db.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(document.storage_path, 60, opensInBrowser ? undefined : { download: document.file_name ?? true });
  if (signed.error) dbFail("documentLink (url)", signed.error);
  return signed.data.signedUrl;
}
