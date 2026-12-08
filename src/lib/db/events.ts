import "server-only";
import { z } from "zod";
import {
  DailyLogSchema,
  ExpenseSchema,
  MaterialsListSchema,
  TaskSchema,
  MEDIA_TYPES,
  type ExtractedEvent,
  type Expense,
  type MediaType,
} from "@/lib/extraction/schema";
import type { Db } from "./client";

/**
 * Repository for `project_events`. Receives the client as a parameter:
 *  - UI: user client (`getUserDb`) → RLS limits to the projects they are a member of;
 *  - ingestion: service role client (`getServiceDb`).
 * Every UI query also filters by `project_id` explicitly.
 */

const STATUS = ["pending_review", "approved", "discarded"] as const;

const BaseRowSchema = z.object({
  id: z.string().min(1),
  project_id: z.string().min(1),
  created_at: z.string().min(1),
  whatsapp_message_id: z.string().min(1),
  sender: z.string(),
  media_type: z.enum(MEDIA_TYPES),
  status: z.enum(STATUS),
  done: z.boolean(),
  original_text: z.string(),
});

/** `project_events` row with `extracted_data` typed according to `event_type`. */
export const EventRowSchema = z.discriminatedUnion("event_type", [
  BaseRowSchema.extend({ event_type: z.literal("task"), extracted_data: TaskSchema }),
  BaseRowSchema.extend({ event_type: z.literal("expense"), extracted_data: ExpenseSchema }),
  BaseRowSchema.extend({ event_type: z.literal("daily_log"), extracted_data: DailyLogSchema }),
  BaseRowSchema.extend({ event_type: z.literal("materials_list"), extracted_data: MaterialsListSchema }),
]);

export type EventRow = z.infer<typeof EventRowSchema>;
export type TaskRow = Extract<EventRow, { event_type: "task" }>;
export type ExpenseRow = Extract<EventRow, { event_type: "expense" }>;
export type DailyLogRow = Extract<EventRow, { event_type: "daily_log" }>;
export type MaterialsListRow = Extract<EventRow, { event_type: "materials_list" }>;

const COLUMNS =
  "id, project_id, created_at, whatsapp_message_id, sender, media_type, event_type, status, done, extracted_data, original_text";

const LIST_LIMIT = 500;

/** Validates rows coming from the database; rows outside the contract are logged and omitted. */
export function parseEventRows(rows: readonly unknown[]): EventRow[] {
  const parsed: EventRow[] = [];
  for (const row of rows) {
    const result = EventRowSchema.safeParse(row);
    if (result.success) {
      parsed.push(result.data);
    } else {
      console.error("[project_events] row outside the contract omitted", z.prettifyError(result.error));
    }
  }
  return parsed;
}

export function dbFail(operation: string, error: { message: string }): never {
  throw new Error(`[db] ${operation} failed: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Ingestion (service role)
// ---------------------------------------------------------------------------

export async function existsByMessageId(db: Db, whatsappMessageId: string): Promise<boolean> {
  const { data, error } = await db
    .from("project_events")
    .select("id")
    .eq("whatsapp_message_id", whatsappMessageId)
    .limit(1);
  if (error) dbFail("existsByMessageId", error);
  return data.length > 0;
}

export interface NewMessage {
  projectId: string;
  whatsappMessageId: string;
  sender: string;
  mediaType: MediaType;
  /** Events of the message, in the AI's order; each one becomes a row with `part` = index. */
  events: readonly ExtractedEvent[];
  originalText: string;
}

/**
 * Inserts the events of a message as `pending_review`, in a single INSERT (all or nothing),
 * with `ON CONFLICT (whatsapp_message_id, part) DO NOTHING`.
 * Auto-approval (when enabled on the project) happens afterwards, event by event.
 */
export interface InsertedEvent {
  id: string;
  event: ExtractedEvent;
}

/** Writes all events of the message in a single INSERT. Returns the ones inserted now (empty if they already existed). */
export async function insertEvents(db: Db, message: NewMessage): Promise<InsertedEvent[]> {
  if (message.events.length === 0) return [];
  const { data, error } = await db
    .from("project_events")
    .upsert(
      message.events.map((event, part) => ({
        project_id: message.projectId,
        whatsapp_message_id: message.whatsappMessageId,
        part,
        sender: message.sender,
        media_type: message.mediaType,
        event_type: event.event_type,
        status: "pending_review",
        extracted_data: event.data,
        original_text: message.originalText,
      })),
      { onConflict: "whatsapp_message_id,part", ignoreDuplicates: true },
    )
    .select("id, part");
  if (error) dbFail("insertEvents", error);
  return data.flatMap(({ id, part }) => {
    const event = message.events[part];
    return event ? [{ id, event }] : [];
  });
}

// ---------------------------------------------------------------------------
// Reads (UI)
// ---------------------------------------------------------------------------

export async function listPendingReview(db: Db, projectId: string): Promise<EventRow[]> {
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .eq("status", "pending_review")
    .order("created_at", { ascending: false })
    // Events from the same message share the same created_at: keep the order the AI returned them in.
    .order("part", { ascending: true })
    .limit(LIST_LIMIT);
  if (error) dbFail("listPendingReview", error);
  return parseEventRows(data);
}

export async function listApprovedTasks(db: Db, projectId: string): Promise<TaskRow[]> {
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .eq("status", "approved")
    .eq("event_type", "task")
    .limit(LIST_LIMIT);
  if (error) dbFail("listApprovedTasks", error);
  return parseEventRows(data).filter((row): row is TaskRow => row.event_type === "task");
}

export async function listApprovedExpenses(db: Db, projectId: string): Promise<ExpenseRow[]> {
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .eq("status", "approved")
    .eq("event_type", "expense")
    .order("created_at", { ascending: false });
  if (error) dbFail("listApprovedExpenses", error);
  return parseEventRows(data).filter((row): row is ExpenseRow => row.event_type === "expense");
}

export async function listApprovedDailyLogs(db: Db, projectId: string): Promise<DailyLogRow[]> {
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .eq("status", "approved")
    .eq("event_type", "daily_log")
    .order("created_at", { ascending: false });
  if (error) dbFail("listApprovedDailyLogs", error);
  return parseEventRows(data).filter((row): row is DailyLogRow => row.event_type === "daily_log");
}

/** Active events (in review or approved) of several projects, for the project list summaries. */
export async function listActiveEvents(db: Db, projectIds: readonly string[]): Promise<EventRow[]> {
  if (projectIds.length === 0) return [];
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .in("project_id", [...projectIds])
    .in("status", ["pending_review", "approved"]);
  if (error) dbFail("listActiveEvents", error);
  return parseEventRows(data);
}

export async function getPendingReview(db: Db, projectId: string, id: string): Promise<EventRow | null> {
  const { data, error } = await db
    .from("project_events")
    .select(COLUMNS)
    .eq("id", id)
    .eq("project_id", projectId)
    .eq("status", "pending_review")
    .limit(1);
  if (error) dbFail("getPendingReview", error);
  return parseEventRows(data)[0] ?? null;
}

// ---------------------------------------------------------------------------
// Mutations (UI)
// ---------------------------------------------------------------------------

/** Approves an event in review, saving the (possibly edited) data. */
export async function approveEvent(db: Db, projectId: string, id: string, event: ExtractedEvent): Promise<boolean> {
  const { data, error } = await db
    .from("project_events")
    .update({ status: "approved", extracted_data: event.data })
    .eq("id", id)
    .eq("project_id", projectId)
    .eq("status", "pending_review")
    .eq("event_type", event.event_type)
    .select("id");
  if (error) dbFail("approveEvent", error);
  return data.length > 0;
}

/**
 * Approves an expense with the reviewed data and links the list items it purchased (transactional RPC).
 * `false` if the event is no longer in review.
 */
export async function approveExpense(
  db: Db,
  id: string,
  data: Expense,
  materialIds: readonly string[],
): Promise<boolean> {
  const { error } = await db.rpc("approve_expense", { p_event: id, p_data: data, p_material_ids: [...materialIds] });
  if (error) {
    if (error.message.includes("event_unavailable")) return false;
    dbFail("approveExpense", error);
  }
  return true;
}

export async function discardEvent(db: Db, projectId: string, id: string): Promise<boolean> {
  const { data, error } = await db
    .from("project_events")
    .update({ status: "discarded" })
    .eq("id", id)
    .eq("project_id", projectId)
    .eq("status", "pending_review")
    .select("id");
  if (error) dbFail("discardEvent", error);
  return data.length > 0;
}

export async function setTaskDone(db: Db, projectId: string, id: string, done: boolean): Promise<boolean> {
  const { data, error } = await db
    .from("project_events")
    .update({ done })
    .eq("id", id)
    .eq("project_id", projectId)
    .eq("status", "approved")
    .eq("event_type", "task")
    .select("id");
  if (error) dbFail("setTaskDone", error);
  return data.length > 0;
}
