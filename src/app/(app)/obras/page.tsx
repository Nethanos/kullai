import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronDown, HardHat, MessageCircleWarning, Plus, TriangleExclamationPoint } from "lucide-react";
import { AppMark } from "@/components/app-mark";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { BudgetBar } from "@/components/budget-bar";
import { LogoutButton } from "@/components/page-header";
import { listActiveEvents } from "@/lib/db/events";
import type { ProjectWithRole } from "@/lib/db/projects";
import { formatBRL } from "@/lib/format";
import { getMyProjects, getSession } from "@/lib/projects/context";
import { summarizeProject, budgetUsage, type ProjectSummary } from "@/lib/projects/summary";

export const metadata: Metadata = { title: "Obras" };

export default function ProjectsPage() {
  return (
    <div className="mx-auto max-w-md pb-10 sm:max-w-xl lg:max-w-6xl lg:px-6">
      <header className="flex items-center gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 lg:pt-8">
        <AppMark className="size-9 lg:hidden" />
        <h1 className="wide flex-1 text-[1.6rem] font-bold tracking-tight">Obras</h1>
        <div className="lg:hidden">
          <LogoutButton />
        </div>
      </header>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <ProjectsList />
      </Suspense>
    </div>
  );
}

async function ProjectsList() {
  const { db } = await getSession();
  const projects = await getMyProjects();
  const events = await listActiveEvents(
    db,
    projects.map((project) => project.id),
  );
  const summaryOf = (projectId: string) => summarizeProject(events.filter((event) => event.project_id === projectId));
  const active = projects.filter((project) => project.status === "active");
  const archived = projects.filter((project) => project.status === "archived");

  return (
    <div className="space-y-4 px-4">
      <Link
        href="/obras/nova"
        className="flex h-12 items-center justify-center gap-2 rounded-lg bg-grafite font-semibold text-papel hover:bg-prumo lg:w-fit lg:px-6"
      >
        <Plus className="size-5" aria-hidden />
        Nova obra
      </Link>

      {projects.length === 0 ? (
        <EmptyState icon={HardHat} title="Nenhuma obra ainda">
          Cadastre sua primeira obra e vincule o grupo do WhatsApp dela. Se alguém te convidou, abra o link do convite.
        </EmptyState>
      ) : null}

      {active.length > 0 ? (
        <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 xl:grid-cols-3">
          {active.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} summary={summaryOf(project.id)} />
            </li>
          ))}
        </ul>
      ) : null}

      {archived.length > 0 ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-1 py-2 text-sm font-semibold text-lapis hover:text-grafite">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-2 space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 xl:grid-cols-3">
            {archived.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} summary={summaryOf(project.id)} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ProjectCard({ project, summary }: { project: ProjectWithRole; summary: ProjectSummary }) {
  const usage = budgetUsage(summary.totals.total, project.planned_budget);
  const isArchived = project.status === "archived";

  return (
    <Link
      href={`/obras/${project.id}`}
      className={`block h-full rounded-lg border border-linha bg-papel p-4 hover:border-grafite ${isArchived ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="wide truncate text-lg font-bold tracking-tight">{project.name}</p>
          {project.address ? <p className="truncate text-sm text-lapis">{project.address}</p> : null}
        </div>
        {project.role === "member" ? (
          <span className="shrink-0 rounded bg-concreto px-1.5 py-0.5 text-xs font-semibold text-lapis">Convidado</span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className={summary.pendingReview > 0 ? "font-semibold" : "text-lapis"}>
          {summary.pendingReview === 0
            ? "Nada para revisar"
            : summary.pendingReview === 1
              ? "1 para revisar"
              : `${summary.pendingReview} para revisar`}
        </span>
        {summary.openBlockers > 0 ? (
          <span className="inline-flex items-center gap-1 font-semibold text-interdicao">
            <TriangleExclamationPoint className="size-4" aria-hidden />
            {summary.openBlockers === 1 ? "1 trava" : `${summary.openBlockers} travas`}
          </span>
        ) : null}
        {!isArchived && project.whatsapp_group_jid === null ? (
          <span className="inline-flex items-center gap-1 font-medium text-trena">
            <MessageCircleWarning className="size-4" aria-hidden />
            Grupo não vinculado
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {usage && project.planned_budget !== null ? (
          <BudgetBar usage={usage} budget={project.planned_budget} tone="light" />
        ) : (
          <p className="text-sm text-lapis">Gasto aprovado: {formatBRL(summary.totals.total)}</p>
        )}
      </div>
    </Link>
  );
}
