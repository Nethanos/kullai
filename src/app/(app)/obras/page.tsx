import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronDown, CreditCard, HardHat, MessageCircleWarning, Plus, TriangleExclamationPoint } from "lucide-react";
import { AppMark } from "@/components/app-mark";
import { AccountBillingNotice } from "@/components/billing-notice";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { BudgetBar } from "@/components/budget-bar";
import { LogoutButton } from "@/components/page-header";
import { listActiveEvents } from "@/lib/db/events";
import type { ProjectWithRole } from "@/lib/db/projects";
import { daysBetween, localDate } from "@/lib/dates";
import { formatBRL, formatShortDate } from "@/lib/format";
import { getMyProjects, getSession } from "@/lib/projects/context";
import { summarizeProject, budgetUsage, type ProjectSummary } from "@/lib/projects/summary";

export const metadata: Metadata = { title: "Obras" };

export default function ProjectsPage() {
  return (
    <div className="mx-auto max-w-md pb-10 sm:max-w-xl lg:max-w-6xl lg:px-6">
      <header className="flex items-center gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 lg:pt-8">
        <AppMark className="size-9 lg:hidden" />
        <h1 className="wide flex-1 text-[1.6rem] font-bold tracking-tight">Obras</h1>
        <Link
          href="/obras/nova"
          className="flex h-11 items-center justify-center gap-1.5 rounded-md bg-grafite px-4 text-sm font-semibold text-papel hover:bg-prumo"
        >
          <Plus className="size-4" aria-hidden />
          Nova obra
        </Link>
        {/* On desktop both live in the sidebar. */}
        <div className="flex items-center lg:hidden">
          <Link
            href="/obras/assinatura"
            className="rounded-md p-2 text-lapis hover:bg-papel hover:text-grafite"
            aria-label="Assinatura"
            title="Assinatura"
          >
            <CreditCard className="size-5" aria-hidden />
          </Link>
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
  const today = localDate(new Date());
  const active = projects.filter((project) => project.status === "active");
  const archived = projects.filter((project) => project.status === "archived");

  return (
    <div className="space-y-4 px-4">
      <AccountBillingNotice db={db} />
      {active.length > 0 ? <TodayLine summaries={active.map((project) => summaryOf(project.id))} /> : null}

      {projects.length === 0 ? (
        <EmptyState icon={HardHat} title="Nenhuma obra ainda">
          Cadastre sua primeira obra e vincule o grupo do WhatsApp dela. Se alguém te convidou, abra o link do convite.
        </EmptyState>
      ) : null}

      {active.length > 0 ? (
        <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 xl:grid-cols-3">
          {active.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} summary={summaryOf(project.id)} today={today} />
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
                <ProjectCard project={project} summary={summaryOf(project.id)} today={today} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/** One line over the list: what is waiting across every active project. */
function TodayLine({ summaries }: { summaries: ProjectSummary[] }) {
  const pending = summaries.reduce((sum, summary) => sum + summary.pendingReview, 0);
  const withPending = summaries.filter((summary) => summary.pendingReview > 0).length;
  const blockers = summaries.reduce((sum, summary) => sum + summary.openBlockers, 0);
  if (pending === 0 && blockers === 0) return <p className="px-1 text-sm text-lapis">Nada para revisar nas suas obras.</p>;
  return (
    <p className="px-1 text-sm text-lapis">
      {pending > 0 ? (
        <>
          <span className="font-semibold text-grafite">{pending === 1 ? "1 para revisar" : `${pending} para revisar`}</span>
          {withPending > 1 ? ` em ${withPending} obras` : null}
        </>
      ) : null}
      {pending > 0 && blockers > 0 ? " · " : null}
      {blockers > 0 ? (
        <span className="font-semibold text-interdicao">{blockers === 1 ? "1 trava" : `${blockers} travas`}</span>
      ) : null}
    </p>
  );
}

/** `Entrega 14 de fev. · em 67 dias`, or overdue in interdicao. */
function Delivery({ date, today }: { date: string; today: string }) {
  const days = daysBetween(today, date);
  if (days < 0) {
    return (
      <span className="font-semibold text-interdicao">
        Entrega {formatShortDate(date)} · atrasada {-days === 1 ? "1 dia" : `${-days} dias`}
      </span>
    );
  }
  return (
    <span>
      Entrega {formatShortDate(date)} · {days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`}
    </span>
  );
}

function ProjectCard({ project, summary, today }: { project: ProjectWithRole; summary: ProjectSummary; today: string }) {
  const usage = budgetUsage(summary.totals.total, project.planned_budget);
  const isArchived = project.status === "archived";
  const unlinked = !isArchived && project.whatsapp_group_jid === null;

  return (
    <Link
      href={`/obras/${project.id}`}
      className={`flex h-full flex-col rounded-lg border border-linha bg-papel p-4 hover:border-grafite ${isArchived ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="wide truncate text-lg font-bold tracking-tight">{project.name}</p>
          <p className="truncate text-sm text-lapis">
            {project.expected_end_date && !isArchived ? <Delivery date={project.expected_end_date} today={today} /> : project.address}
          </p>
        </div>
        {project.role === "member" ? (
          <span className="shrink-0 rounded bg-concreto px-1.5 py-0.5 text-xs font-semibold text-lapis">Convidado</span>
        ) : null}
      </div>

      {summary.pendingReview > 0 || summary.openBlockers > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {summary.pendingReview > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-grafite px-2 py-1 text-xs font-semibold text-papel">
              {summary.pendingReview === 1 ? "1 para revisar" : `${summary.pendingReview} para revisar`}
            </span>
          ) : null}
          {summary.openBlockers > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-interdicao-claro px-2 py-1 text-xs font-semibold text-interdicao">
              <TriangleExclamationPoint className="size-3.5" aria-hidden />
              {summary.openBlockers === 1 ? "1 trava" : `${summary.openBlockers} travas`}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-sm text-lapis">Nada para revisar</p>
      )}

      <div className="mt-auto pt-4">
        {usage && project.planned_budget !== null ? (
          <>
            <p className={`wide mb-1.5 text-sm font-bold tabular-nums ${usage.overBudget ? "text-interdicao" : ""}`}>
              {formatBRL(summary.totals.total)}
            </p>
            <BudgetBar usage={usage} budget={project.planned_budget} tone="light" />
          </>
        ) : (
          <p className="text-sm text-lapis">
            Gasto aprovado: <span className="wide font-bold text-grafite tabular-nums">{formatBRL(summary.totals.total)}</span>
          </p>
        )}
      </div>

      {unlinked ? (
        <span className="mt-3 flex items-center gap-2 rounded-md bg-trena-claro px-3 py-2 text-sm font-semibold text-trena">
          <MessageCircleWarning className="size-4 shrink-0" aria-hidden />
          Grupo do WhatsApp não vinculado
        </span>
      ) : null}
    </Link>
  );
}
