import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, CircleCheck } from "lucide-react";
import { BottleneckItem } from "@/components/bottleneck-item";
import { BudgetBar } from "@/components/budget-bar";
import { ListSkeleton } from "@/components/list-skeleton";
import { localDate } from "@/lib/dates";
import { listActiveEvents } from "@/lib/db/events";
import { listMaterials } from "@/lib/db/materials";
import { formatBRL, formatDayTitle } from "@/lib/format";
import { getProjectContext } from "@/lib/projects/context";
import { describePending, projectOverview } from "@/lib/projects/overview";
import { budgetUsage, calculateTotals } from "@/lib/projects/summary";

export const metadata: Metadata = { title: "Resumo" };

/** How many urgent tasks the home lists before sending to Gargalos. */
const URGENT_SHOWN = 3;

/** The project's home: what needs you now, the budget, materials and the latest log. */
export default function OverviewPage({ params }: PageProps<"/obras/[projectId]">) {
  return (
    <>
      {/* Phones: the project name is the screen title. Desktop: the project is in the sidebar, so the page is titled. */}
      <h2 className="sr-only lg:not-sr-only lg:px-5 lg:pt-4 lg:pb-6 lg:wide lg:text-[1.6rem] lg:leading-8 lg:font-bold lg:tracking-tight">
        Resumo
      </h2>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Overview params={params} />
      </Suspense>
    </>
  );
}

async function Overview({ params }: Pick<PageProps<"/obras/[projectId]">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const [events, materials] = await Promise.all([listActiveEvents(db, [project.id]), listMaterials(db, project.id)]);
  const today = localDate(new Date());
  const overview = projectOverview(events, today);
  const totals = calculateTotals(events);
  const usage = budgetUsage(totals.total, project.planned_budget);
  const base = `/obras/${project.id}`;
  const bought = materials.filter((material) => material.purchased).length;
  const nothingToDo = overview.pendingTotal === 0 && overview.urgent.length === 0;

  return (
    <div className="grid gap-6 px-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section aria-label="Orçamento" className="rounded-lg bg-grafite px-5 py-5 text-papel lg:col-start-2 lg:row-start-1">
        <p className="text-sm text-papel/70">Gasto aprovado</p>
        <p className="wide mt-1 text-[2.5rem] leading-none font-bold tracking-tight tabular-nums">{formatBRL(totals.total)}</p>
        {usage && project.planned_budget !== null ? (
          <div className="mt-4">
            <BudgetBar usage={usage} budget={project.planned_budget} tone="dark" />
          </div>
        ) : (
          <Link
            href={`${base}/configuracoes`}
            className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-papel/70 underline-offset-2 hover:text-papel hover:underline"
          >
            Defina o orçamento previsto para acompanhar o saldo
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
        <Link
          href={`${base}/financeiro`}
          className="mt-4 flex min-h-11 items-center justify-between border-t border-papel/15 pt-3 text-sm text-papel/70 hover:text-papel"
        >
          {totals.count === 1 ? "1 gasto aprovado" : `${totals.count} gastos aprovados`}
          <span className="inline-flex items-center gap-1 font-medium">
            Ver financeiro
            <ChevronRight className="size-4" aria-hidden />
          </span>
        </Link>
      </section>

      <section aria-labelledby="needs-you" className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <h3 id="needs-you" className="mb-3 px-1 text-lg font-semibold">
          Precisa de você
        </h3>

        {nothingToDo ? (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-prumo/30 bg-prumo-claro px-4 py-3 text-sm text-prumo">
            <CircleCheck className="size-4 shrink-0" aria-hidden />
            Nada para revisar e nenhuma pendência urgente.
          </p>
        ) : null}

        <ul className="space-y-3">
          {overview.pendingTotal > 0 ? (
            <li>
              <Link
                href={`${base}/triagem`}
                className="flex min-h-16 items-center gap-3 rounded-lg border border-linha bg-papel p-3 pr-4 hover:border-grafite"
              >
                <span className="wide grid size-10 shrink-0 place-items-center rounded-md bg-grafite text-lg font-bold text-papel tabular-nums">
                  {overview.pendingTotal}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Para revisar na triagem</span>
                  <span className="block text-sm text-lapis">{describePending(overview.pending)}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-lapis" aria-hidden />
              </Link>
            </li>
          ) : null}
          {overview.urgent.slice(0, URGENT_SHOWN).map((task) => (
            <BottleneckItem key={task.id} task={task} today={today} />
          ))}
        </ul>

        {overview.openTasks > 0 ? (
          <Link
            href={`${base}/gargalos`}
            className="mt-2 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-medium text-lapis hover:text-grafite"
          >
            {overview.openTasks === 1 ? "Ver a pendência em aberto" : `Ver as ${overview.openTasks} pendências em aberto`}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </section>

      <div className="space-y-6 lg:col-start-2 lg:row-start-2">
        {materials.length > 0 ? (
          <section aria-labelledby="materials-progress">
            <Link href={`${base}/materiais`} className="block rounded-lg border border-linha bg-papel p-4 hover:border-grafite">
              <span className="flex items-baseline justify-between gap-3">
                <span id="materials-progress" className="font-semibold">
                  Materiais
                </span>
                <span className="text-sm text-lapis tabular-nums">
                  {bought} de {materials.length} comprados
                </span>
              </span>
              <span
                role="meter"
                aria-label="Itens comprados"
                aria-valuemin={0}
                aria-valuemax={materials.length}
                aria-valuenow={bought}
                className="mt-3 block h-2 overflow-hidden rounded-full bg-concreto"
              >
                <span
                  className="block h-full rounded-full bg-prumo"
                  style={{ width: `${Math.round((bought / materials.length) * 100)}%` }}
                />
              </span>
            </Link>
          </section>
        ) : null}

        {overview.latestLog ? (
          <section aria-labelledby="latest-log">
            <div className="mb-2 flex items-baseline justify-between px-1">
              <h3 id="latest-log" className="font-semibold">
                Última atualização
              </h3>
              <Link href={`${base}/diario`} className="text-sm font-medium text-lapis hover:text-grafite">
                Ver diário
              </Link>
            </div>
            <div className="rounded-lg border border-linha bg-papel p-4">
              <p className="flex justify-between gap-3 text-xs text-lapis">
                <span>{formatDayTitle(localDate(new Date(overview.latestLog.created_at)))}</span>
                {overview.latestLog.extracted_data.crew ? <span>{overview.latestLog.extracted_data.crew}</span> : null}
              </p>
              <p className="mt-1 font-semibold">{overview.latestLog.extracted_data.area}</p>
              <p className="mt-0.5 text-sm">{overview.latestLog.extracted_data.progress}</p>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
