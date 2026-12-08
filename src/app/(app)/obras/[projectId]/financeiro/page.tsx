import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, ClipboardList, Paperclip, Receipt, Wallet } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { BudgetBar } from "@/components/budget-bar";
import { SectionHeader } from "@/components/page-header";
import { groupByDay } from "@/lib/dates";
import { documentsByMessage } from "@/lib/db/documents";
import { listApprovedExpenses, type ExpenseRow } from "@/lib/db/events";
import { listMaterials } from "@/lib/db/materials";
import { CATEGORY_LABEL, formatBRL, formatDayTitle, formatShortDate } from "@/lib/format";
import { getProjectContext } from "@/lib/projects/context";
import { calculateTotals, budgetUsage } from "@/lib/projects/summary";

export const metadata: Metadata = { title: "Financeiro" };

export default function FinancePage({ params }: PageProps<"/obras/[projectId]/financeiro">) {
  return (
    <>
      <SectionHeader title="Financeiro" description="Gastos aprovados e consumo do orçamento." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <FinanceContent params={params} />
      </Suspense>
    </>
  );
}

async function FinanceContent({ params }: Pick<PageProps<"/obras/[projectId]/financeiro">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const [expenses, materials] = await Promise.all([listApprovedExpenses(db, project.id), listMaterials(db, project.id)]);
  const plannedMaterials = materials.reduce((sum, material) => sum + (material.planned_amount ?? 0), 0);
  const listHasPrices = materials.some((material) => material.planned_amount !== null);
  const purchasedMaterials = materials.filter((material) => material.purchased).length;
  // Totals recomputed on every request from the approved expenses.
  const totals = calculateTotals(expenses);
  const usage = budgetUsage(totals.total, project.planned_budget);
  const groups = groupByDay(expenses);
  const files = await documentsByMessage(
    db,
    project.id,
    expenses.map((expense) => expense.whatsapp_message_id),
  );

  return (
    <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-2">
      <div className="lg:sticky lg:top-6">
        <section aria-label="Totais de gastos aprovados" className="mx-4 rounded-lg bg-grafite px-5 py-5 text-papel">
          <p className="text-sm text-papel/70">Total gasto</p>
          <p className="wide mt-1 text-[2.5rem] leading-none font-bold tracking-tight tabular-nums">
            {formatBRL(totals.total)}
          </p>
          {usage && project.planned_budget !== null ? (
            <div className="mt-4">
              <BudgetBar usage={usage} budget={project.planned_budget} tone="dark" />
            </div>
          ) : null}
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-papel/15 pt-4">
            <div>
              <dt className="text-sm text-papel/70">Material</dt>
              <dd className="wide mt-0.5 text-lg font-semibold tabular-nums">{formatBRL(totals.material)}</dd>
            </div>
            <div>
              <dt className="text-sm text-papel/70">Mão de obra</dt>
              <dd className="wide mt-0.5 text-lg font-semibold tabular-nums">{formatBRL(totals.labor)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-papel/60">
            {totals.count === 1 ? "1 gasto aprovado" : `${totals.count} gastos aprovados`}
          </p>
        </section>

        {materials.length > 0 ? (
          <Link
            href={`/obras/${project.id}/materiais`}
            className="mx-4 mt-3 flex items-center gap-3 rounded-lg border border-linha bg-papel px-4 py-3 hover:border-grafite"
          >
            <ClipboardList className="size-5 shrink-0 text-lapis" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {listHasPrices ? `Lista de materiais: ${formatBRL(plannedMaterials)} previstos` : "Lista de materiais sem preços"}
              </span>
              <span className="block text-sm text-lapis">
                {purchasedMaterials} de {materials.length} {materials.length === 1 ? "item comprado" : "itens comprados"}
              </span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-lapis" aria-hidden />
          </Link>
        ) : null}
      </div>

      {groups.length === 0 ? (
        <EmptyState icon={Wallet} title="Nenhum gasto aprovado">
          Comprovantes e notas aprovados na Triagem aparecem aqui, somados nos totais.
        </EmptyState>
      ) : (
        <div className="mt-6 space-y-6 px-4 lg:mt-0">
          {groups.map((group) => (
            <section key={group.day} aria-labelledby={`day-${group.day}`}>
              <h3 id={`day-${group.day}`} className="mb-2 px-1 text-sm font-semibold text-lapis">
                {formatDayTitle(group.day)}
              </h3>
              <ul className="divide-y divide-linha rounded-lg border border-linha bg-papel">
                {group.items.map((expense) => (
                  <ExpenseRowItem
                    key={expense.id}
                    expense={expense}
                    file={files[expense.whatsapp_message_id] ? `/obras/${project.id}/documentos/${files[expense.whatsapp_message_id]}` : null}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function ExpenseRowItem({ expense, file }: { expense: ExpenseRow; file: string | null }) {
  const data = expense.extracted_data;
  const details = [
    CATEGORY_LABEL[data.category],
    data.payee,
    data.paid_on ? `pago em ${formatShortDate(data.paid_on)}` : null,
  ].filter((part) => part !== null);

  return (
    <li className="flex gap-3 px-4 py-3">
      <Receipt className="mt-0.5 size-4 shrink-0 text-prumo" aria-label="Gasto" role="img" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{data.description}</p>
        <p className="mt-0.5 text-sm text-lapis">{details.join(", ")}</p>
        {file ? (
          <a
            href={file}
            target="_blank"
            rel="noopener"
            className="mt-1 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
          >
            <Paperclip className="size-3.5" aria-hidden />
            Nota ou comprovante
          </a>
        ) : null}
      </div>
      <p className="wide shrink-0 font-semibold tabular-nums">{formatBRL(data.total_amount)}</p>
    </li>
  );
}
