"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { EventRow } from "@/lib/db/events";
import { formatBRL, formatDateTime } from "@/lib/format";
import { TypeBadge } from "./event-meta";
import { TriageCard, type TriageContext } from "./triage-card";

/** One line that names the item in the queue: what the AI understood, not the raw message. */
function queueLabel(event: EventRow): string {
  switch (event.event_type) {
    case "task":
      return event.extracted_data.title;
    case "expense":
      return `${event.extracted_data.description} · ${formatBRL(event.extracted_data.total_amount)}`;
    case "daily_log":
      return event.extracted_data.area;
    case "materials_list":
      return event.extracted_data.title;
  }
}

/**
 * Review one item at a time. Phone: the current card with a progress strip and previous/next.
 * Desktop (`lg`): the queue on the left, the open item on the right.
 * Approving or discarding revalidates the page, so the item leaves `events` and the next one opens.
 */
export function TriageQueue({ events, context }: { events: ReadonlyArray<EventRow>; context: TriageContext }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Items handled in this visit count as done; new ones arriving from the group raise the total.
  const [seen, setSeen] = useState(events.length);
  if (events.length > seen) setSeen(events.length);
  const total = Math.max(seen, events.length);
  const done = total - events.length;

  const index = Math.max(
    0,
    events.findIndex((event) => event.id === selectedId),
  );
  const current = events[index];
  if (!current) return null;
  const select = (next: number) => setSelectedId(events[(next + events.length) % events.length]?.id ?? null);

  return (
    <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="px-1 lg:sticky lg:top-6 lg:px-0">
        <div className="flex items-center gap-2">
          <p className="flex-1 text-sm font-semibold tabular-nums" aria-live="polite">
            {events.length === 1 ? "Último item" : `${index + 1} de ${events.length} para revisar`}
          </p>
          {events.length > 1 ? (
            <div className="-my-1 flex lg:hidden">
              <button
                type="button"
                onClick={() => select(index - 1)}
                className="rounded-md p-2.5 text-lapis hover:bg-papel hover:text-grafite"
                aria-label="Item anterior"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => select(index + 1)}
                className="rounded-md p-2.5 text-lapis hover:bg-papel hover:text-grafite"
                aria-label="Próximo item"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </div>
          ) : null}
        </div>
        <div
          role="progressbar"
          aria-label="Revisados nesta visita"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-linha"
        >
          <div className="h-full rounded-full bg-prumo transition-[width]" style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
        </div>
        {done > 0 ? (
          <p className="mt-1.5 text-xs text-lapis">
            {done === 1 ? "1 revisado agora" : `${done} revisados agora`}
          </p>
        ) : null}

        <ul aria-label="Fila de revisão" className="mt-4 hidden space-y-2 lg:block">
          {events.map((event, position) => {
            const active = position === index;
            return (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(event.id)}
                  aria-current={active ? "true" : undefined}
                  className={`block w-full rounded-md border px-3 py-2.5 text-left hover:border-grafite ${
                    active ? "border-grafite bg-papel" : "border-linha bg-papel/60"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <TypeBadge type={event.event_type} />
                    <time dateTime={event.created_at} className="text-xs text-lapis tabular-nums">
                      {formatDateTime(event.created_at)}
                    </time>
                  </span>
                  <span className="mt-1.5 line-clamp-2 block text-sm font-semibold">{queueLabel(event)}</span>
                  <span className="block truncate text-xs text-lapis">{event.sender}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-4 lg:mt-0">
        <TriageCard key={current.id} event={current} context={context} />
      </div>
    </div>
  );
}
