import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { MaterialsImport } from "@/components/materials-import";
import { MaterialsList, type MaterialItemView } from "@/components/materials-list";
import { SectionHeader } from "@/components/page-header";
import { listApprovedExpenses } from "@/lib/db/events";
import { listMaterials } from "@/lib/db/materials";
import { formatBRL } from "@/lib/format";
import { summarizeMaterials, type MaterialsSummary } from "@/lib/materials/summary";
import { getProjectContext } from "@/lib/projects/context";

export const metadata: Metadata = { title: "Materiais" };

/** The import (this page's Server Action) reads spreadsheets with the AI: it can take tens of seconds. */
export const maxDuration = 60;

export default function MaterialsPage({ params }: PageProps<"/obras/[projectId]/materiais">) {
  return (
    <>
      <SectionHeader title="Materiais" description="O que a obra precisa comprar e o que já foi comprado." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <MaterialsContent params={params} />
      </Suspense>
    </>
  );
}

function Summary({ summary }: { summary: MaterialsSummary }) {
  const percent = summary.items === 0 ? 0 : Math.round((summary.purchased / summary.items) * 100);
  const over = summary.linkedPaid - summary.plannedPurchased;
  const noPrices = summary.items > 0 && summary.itemsWithoutAmount === summary.items;
  /** On desktop the four figures sit side by side in one strip. */
  const cell = "lg:px-5 lg:py-4";

  return (
    <section
      aria-label="Previsto e comprado"
      className="mx-4 grid grid-cols-2 gap-x-4 rounded-lg border border-linha bg-papel px-5 py-4 lg:grid-cols-4 lg:divide-x lg:divide-linha lg:p-0"
    >
      <div className={`col-span-2 lg:col-span-1 ${cell}`}>
        {noPrices ? (
          <>
            <p className="text-sm text-lapis">Lista sem preços</p>
            <p className="wide mt-0.5 text-[2rem] leading-none font-bold tracking-tight tabular-nums lg:text-[1.6rem]">
              {summary.items === 1 ? "1 item" : `${summary.items} itens`}
            </p>
            <p className="mt-1 text-xs text-lapis">Importe o orçamento com valores para ver o total previsto.</p>
          </>
        ) : (
          <>
            <p className="text-sm text-lapis">Previsto na lista</p>
            <p className="wide mt-0.5 text-[2rem] leading-none font-bold tracking-tight tabular-nums lg:text-[1.6rem]">
              {formatBRL(summary.totalPlanned)}
            </p>
          </>
        )}
        {summary.itemsWithoutAmount > 0 && summary.itemsWithoutAmount < summary.items ? (
          <p className="mt-1 text-xs text-lapis">
            {summary.itemsWithoutAmount === 1 ? "1 item sem preço" : `${summary.itemsWithoutAmount} itens sem preço`} fora da soma
          </p>
        ) : null}
      </div>

      <div className={`col-span-2 mt-4 lg:col-span-1 lg:mt-0 ${cell}`}>
        <p className="hidden text-sm text-lapis lg:block">Itens comprados</p>
        <p className="wide hidden text-[1.6rem] leading-tight font-bold tracking-tight tabular-nums lg:block">
          {summary.purchased} <span className="text-base text-lapis">de {summary.items}</span>
        </p>
        <div
          role="meter"
          aria-label="Itens comprados"
          aria-valuemin={0}
          aria-valuemax={summary.items}
          aria-valuenow={summary.purchased}
          aria-valuetext={`${summary.purchased} de ${summary.items} itens comprados`}
          className="h-2 overflow-hidden rounded-full bg-concreto lg:mt-2"
        >
          <div className="h-full rounded-full bg-prumo" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-lapis lg:hidden">
          {summary.purchased} de {summary.items} {summary.items === 1 ? "item comprado" : "itens comprados"}
        </p>
      </div>

      {summary.purchased > 0 ? (
        <>
          <div className={`mt-4 border-t border-linha pt-4 lg:mt-0 lg:border-t-0 ${cell}`}>
            <p className="text-sm text-lapis">Previsto do comprado</p>
            <p className="wide mt-0.5 font-semibold tabular-nums lg:text-[1.6rem] lg:leading-tight lg:font-bold">
              {formatBRL(summary.plannedPurchased)}
            </p>
          </div>
          <div className={`mt-4 border-t border-linha pt-4 lg:mt-0 lg:border-t-0 ${cell}`}>
            <p className="text-sm text-lapis">Pago nesses itens</p>
            <p
              className={`wide mt-0.5 font-semibold tabular-nums lg:text-[1.6rem] lg:leading-tight lg:font-bold ${over > 0.005 ? "text-interdicao" : ""}`}
            >
              {formatBRL(summary.linkedPaid)}
            </p>
            {over > 0.005 ? (
              <p className="mt-1 text-sm font-semibold text-interdicao lg:text-xs">{formatBRL(over)} acima do previsto</p>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

async function MaterialsContent({ params }: Pick<PageProps<"/obras/[projectId]/materiais">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const [materials, expenses] = await Promise.all([listMaterials(db, project.id), listApprovedExpenses(db, project.id)]);

  const expenseAmount = new Map(
    expenses.map((expense) => [expense.id, expense.extracted_data.total_amount] as const),
  );
  const summary = summarizeMaterials(materials, expenseAmount);

  const items: MaterialItemView[] = materials.map((material) => {
    const payment = summary.payments.get(material.id);
    return {
      id: material.id,
      projectId: project.id,
      section: material.section,
      description: material.description,
      unit: material.unit,
      quantity: material.quantity,
      unit_price: material.unit_price,
      planned_amount: material.planned_amount,
      supplier: material.supplier,
      purchased: material.purchased,
      exclusivePaid: payment?.exclusivePaid ?? 0,
      sharedPurchases: payment?.sharedPurchases ?? [],
    };
  });

  if (materials.length === 0) {
    return (
      <>
        <EmptyState icon={ClipboardList} title="Nenhuma lista de materiais ainda">
          Mande a planilha de materiais no grupo da obra ou importe aqui. Os itens passam pela Triagem antes de entrar.
        </EmptyState>
        <MaterialsImport projectId={project.id} hasList={false} />
      </>
    );
  }

  return (
    <div className="lg:space-y-6">
      <div>
        <Summary summary={summary} />
        <div className="lg:max-w-xl">
          <MaterialsImport projectId={project.id} hasList />
        </div>
      </div>
      <MaterialsList items={items} />
    </div>
  );
}
