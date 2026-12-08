import type { Metadata } from "next";
import { Suspense } from "react";
import { Construction } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { BottleneckItem } from "@/components/bottleneck-item";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { localDate } from "@/lib/dates";
import { listApprovedTasks, type TaskRow } from "@/lib/db/events";
import { getProjectContext } from "@/lib/projects/context";

export const metadata: Metadata = { title: "Gargalos" };

/** Blockers first, then nearest due date (no due date last), then oldest. */
function compareBottlenecks(a: TaskRow, b: TaskRow): number {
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

export default function BottlenecksPage({ params }: PageProps<"/obras/[projectId]/gargalos">) {
  return (
    <>
      <SectionHeader title="Gargalos" description="Pendências aprovadas, com o que trava a obra no topo." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <BottlenecksList params={params} />
      </Suspense>
    </>
  );
}

async function BottlenecksList({ params }: Pick<PageProps<"/obras/[projectId]/gargalos">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const tasks = await listApprovedTasks(db, project.id);
  const today = localDate(new Date());

  if (tasks.length === 0) {
    return (
      <EmptyState icon={Construction} title="Nenhuma pendência aprovada">
        Aprove pendências na Triagem para acompanhar prazos e bloqueios aqui.
      </EmptyState>
    );
  }

  const open = tasks.filter((t) => !t.done).sort(compareBottlenecks);
  const done = tasks.filter((t) => t.done).sort(compareBottlenecks);
  const blocking = open.filter((t) => t.extracted_data.blocks_stage).length;
  const overdue = open.filter((t) => t.extracted_data.due_date !== null && t.extracted_data.due_date < today).length;

  return (
    <div className="space-y-6 px-4">
      <section aria-labelledby="open-bottlenecks">
        <h3 id="open-bottlenecks" className="mb-3 flex items-baseline justify-between px-1">
          <span className="font-semibold">Em aberto</span>
          <span className="text-sm text-lapis">
            {blocking > 0 ? <span className="font-semibold text-interdicao">{blocking} travando etapa</span> : null}
            {blocking > 0 && overdue > 0 ? ", " : null}
            {overdue > 0 ? (
              <span className="font-semibold text-interdicao">
                {overdue} atrasada{overdue > 1 ? "s" : ""}
              </span>
            ) : null}
            {blocking === 0 && overdue === 0 ? `${open.length}` : null}
          </span>
        </h3>
        {open.length > 0 ? (
          <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {open.map((task) => (
              <BottleneckItem key={task.id} task={task} today={today} />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-linha px-4 py-6 text-center text-sm text-lapis">
            Todas as pendências foram concluídas.
          </p>
        )}
      </section>

      {done.length > 0 ? (
        <section aria-labelledby="done-bottlenecks">
          <h3 id="done-bottlenecks" className="mb-3 flex items-baseline justify-between px-1">
            <span className="font-semibold">Concluídas</span>
            <span className="text-sm text-lapis">{done.length}</span>
          </h3>
          <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {done.map((task) => (
              <BottleneckItem key={task.id} task={task} today={today} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
