/** Domain enums, dependency-free (safe for client components). */
/** Persisted event types. A message with nothing actionable produces no event (empty list). */
export const EVENT_TYPES = ["task", "expense", "daily_log", "materials_list"] as const;
/** A message can cover several subjects; each becomes an event (limit against degenerate outputs). */
export const MAX_EVENTS_PER_MESSAGE = 5;
export const EXPENSE_CATEGORIES = ["material", "labor", "fees_shipping", "other"] as const;
export const MEDIA_TYPES = ["text", "audio", "image", "document"] as const;

export type ActionableEventType = (typeof EVENT_TYPES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type MediaType = (typeof MEDIA_TYPES)[number];
