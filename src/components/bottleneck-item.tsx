"use client";

import { useOptimistic, useState, useTransition } from "react";
import { CalendarClock, TriangleExclamationPoint, User } from "lucide-react";
import { toggleDoneAction } from "@/app/(app)/obras/[projectId]/actions";
import type { TaskRow } from "@/lib/db/events";
import { dueStatus, formatShortDate, type DueStatus } from "@/lib/format";

const DUE_TONE: Record<DueStatus["tone"], string> = {
  overdue: "text-interdicao font-semibold",
  today: "text-trena font-semibold",
  soon: "text-trena",
  future: "text-lapis",
};

export function BottleneckItem({ task, today }: { task: TaskRow; today: string }) {
  const [done, setOptimisticDone] = useOptimistic(task.done);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const data = task.extracted_data;
  const blocking = data.blocks_stage && !done;
  const due = data.due_date && !done ? dueStatus(data.due_date, today) : null;
  const checkboxId = `done-${task.id}`;

  function toggle(next: boolean) {
    setError(null);
    startTransition(async () => {
      setOptimisticDone(next);
      const result = await toggleDoneAction(task.project_id, task.id, next);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li
      className={`relative flex overflow-hidden rounded-lg border bg-papel ${
        blocking ? "border-interdicao" : "border-linha"
      } ${done ? "opacity-60" : ""}`}
    >
      {blocking ? <span aria-hidden className="fita-zebrada w-2 shrink-0" /> : null}

      <div className="flex min-w-0 flex-1 gap-3 p-4">
        <input
          id={checkboxId}
          type="checkbox"
          checked={done}
          onChange={(event) => toggle(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-prumo"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={checkboxId} className={`block font-semibold ${done ? "line-through" : ""}`}>
            {data.title}
          </label>

          {blocking ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-interdicao">
              <TriangleExclamationPoint className="size-4 shrink-0" aria-hidden />
              {data.affected_stage ? `Trava a etapa: ${data.affected_stage}` : "Trava outra etapa da obra"}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-lapis">
            <span className="inline-flex items-center gap-1">
              <User className="size-3.5" aria-hidden />
              {data.assignee}
            </span>
            {data.due_date ? (
              <span className={`inline-flex items-center gap-1 ${due ? DUE_TONE[due.tone] : ""}`}>
                <CalendarClock className="size-3.5" aria-hidden />
                <time dateTime={data.due_date}>{formatShortDate(data.due_date)}</time>
                {due ? <span>({due.label.toLowerCase()})</span> : null}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5" aria-hidden />
                Sem prazo
              </span>
            )}
          </div>

          {error ? (
            <p role="alert" className="mt-2 text-sm text-interdicao">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}
