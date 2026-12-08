import type { Metadata } from "next";
import { Suspense } from "react";
import { NotebookPen } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { groupByDay } from "@/lib/dates";
import { listApprovedDailyLogs, type DailyLogRow } from "@/lib/db/events";
import { formatDayTitle, formatTime } from "@/lib/format";
import { getProjectContext } from "@/lib/projects/context";

export const metadata: Metadata = { title: "Diário" };

export default function DailyLogPage({ params }: PageProps<"/obras/[projectId]/diario">) {
  return (
    <>
      <SectionHeader title="Diário" description="Avanço da obra por dia, aprovado na Triagem." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <DailyLogContent params={params} />
      </Suspense>
    </>
  );
}

async function DailyLogContent({ params }: Pick<PageProps<"/obras/[projectId]/diario">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const groups = groupByDay(await listApprovedDailyLogs(db, project.id));

  if (groups.length === 0) {
    return (
      <EmptyState icon={NotebookPen} title="Nenhum registro no diário">
        Relatos de serviço feito ou iniciado, aprovados na Triagem, aparecem aqui por dia e ambiente.
      </EmptyState>
    );
  }

  return (
    <div className="mt-2 space-y-6 px-4 lg:max-w-3xl">
      {groups.map((group) => (
        <section key={group.day} aria-labelledby={`day-${group.day}`}>
          <h3 id={`day-${group.day}`} className="mb-2 px-1 text-sm font-semibold text-lapis">
            {formatDayTitle(group.day)}
          </h3>
          <ul className="divide-y divide-linha rounded-lg border border-linha bg-papel">
            {group.items.map((entry) => (
              <DailyLogRowItem key={entry.id} entry={entry} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DailyLogRowItem({ entry }: { entry: DailyLogRow }) {
  const data = entry.extracted_data;
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-concreto px-1.5 py-0.5 text-xs font-semibold">{data.area}</span>
        <time dateTime={entry.created_at} className="text-xs text-lapis tabular-nums">
          {formatTime(entry.created_at)}
        </time>
      </div>
      <p className="mt-1">{data.progress}</p>
      {data.crew ? <p className="mt-0.5 text-sm text-lapis">Equipe: {data.crew}</p> : null}
    </li>
  );
}
