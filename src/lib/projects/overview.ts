import type { DailyLogRow, EventRow, TaskRow } from "@/lib/db/events";
import { EVENT_TYPES, type ActionableEventType } from "@/lib/extraction/constants";
import { dueStatus } from "@/lib/format";

/** Blockers first, then nearest due date (no due date last), then oldest. */
export function compareBottlenecks(a: TaskRow, b: TaskRow): number {
  const blocksA = a.extracted_data.blocks_stage ? 0 : 1;
  const blocksB = b.extracted_data.blocks_stage ? 0 : 1;
  if (blocksA !== blocksB) return blocksA - blocksB;

  const dueA = a.extracted_data.due_date;
  const dueB = b.extracted_data.due_date;
  if (dueA !== dueB) {
    if (dueA === null) return 1;
    if (dueB === null) return -1;
    return dueA < dueB ? -1 : 1;
  }
  return a.created_at.localeCompare(b.created_at);
}

const PENDING_NAME: Record<ActionableEventType, [one: string, many: string]> = {
  task: ["1 pendência", "pendências"],
  expense: ["1 gasto", "gastos"],
  daily_log: ["1 registro do diário", "registros do diário"],
  materials_list: ["1 lista de materiais", "listas de materiais"],
};

/** `{ expense: 2, task: 1 }` → `2 gastos e 1 pendência`. */
export function describePending(counts: Partial<Record<ActionableEventType, number>>): string {
  const parts = EVENT_TYPES
    .filter((type) => (counts[type] ?? 0) > 0)
    .map((type) => {
      const count = counts[type] ?? 0;
      const [one, many] = PENDING_NAME[type];
      return count === 1 ? one : `${count} ${many}`;
    });
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;
}

export interface ProjectOverview {
  /** Items waiting in Triagem, per kind. */
  pending: Partial<Record<ActionableEventType, number>>;
  pendingTotal: number;
  /** Open tasks that need attention now: blocking a stage, overdue or due within 3 days. Most urgent first. */
  urgent: TaskRow[];
  openTasks: number;
  latestLog: DailyLogRow | null;
}

/** What the project's home shows, from its active events (in review or approved). Pure. */
export function projectOverview(events: readonly EventRow[], today: string): ProjectOverview {
  const pending: Partial<Record<ActionableEventType, number>> = {};
  let pendingTotal = 0;
  const open: TaskRow[] = [];
  let latestLog: DailyLogRow | null = null;

  for (const event of events) {
    if (event.status === "pending_review") {
      pending[event.event_type] = (pending[event.event_type] ?? 0) + 1;
      pendingTotal += 1;
      continue;
    }
    if (event.status !== "approved") continue;
    if (event.event_type === "task" && !event.done) open.push(event);
    if (event.event_type === "daily_log" && (latestLog === null || event.created_at > latestLog.created_at)) {
      latestLog = event;
    }
  }

  const urgent = open
    .filter((task) => {
      if (task.extracted_data.blocks_stage) return true;
      const due = task.extracted_data.due_date;
      return due !== null && dueStatus(due, today).tone !== "future";
    })
    .sort(compareBottlenecks);

  return { pending, pendingTotal, urgent, openTasks: open.length, latestLog };
}
