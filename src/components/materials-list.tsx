"use client";

import { useOptimistic, useState, useTransition } from "react";
import { togglePurchasedAction } from "@/app/(app)/obras/[projectId]/materiais/actions";
import { formatBRL } from "@/lib/format";
import { formatAmount, formatQuantity, itemDetail } from "@/lib/materials/format";

export interface MaterialItemView {
  id: string;
  projectId: string;
  section: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  planned_amount: number | null;
  supplier: string | null;
  purchased: boolean;
  exclusivePaid: number;
  sharedPurchases: { expenseId: string; amount: number; items: number }[];
}

const FILTERS = [
  { id: "pending", label: "A comprar" },
  { id: "purchased", label: "Comprados" },
  { id: "all", label: "Todos" },
] as const;

type Filter = (typeof FILTERS)[number]["id"];

/** A spreadsheet section in all caps (`ILUMINAÇÃO`) shows as `Iluminação`; anything else stays as it came. */
function sectionTitle(section: string): string {
  if (section !== section.toLocaleUpperCase("pt-BR") || section === section.toLocaleLowerCase("pt-BR")) return section;
  const lower = section.toLocaleLowerCase("pt-BR");
  return lower.charAt(0).toLocaleUpperCase("pt-BR") + lower.slice(1);
}

/** Anchor id of a section: `Elétrica` → `secao-eletrica`. */
function sectionAnchor(section: string): string {
  const slug = section
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `secao-${slug || "sem-nome"}`;
}

function groupBySection(items: ReadonlyArray<MaterialItemView>): Map<string, MaterialItemView[]> {
  const sections = new Map<string, MaterialItemView[]>();
  for (const item of items) {
    const key = item.section ?? "Sem seção";
    sections.set(key, [...(sections.get(key) ?? []), item]);
  }
  return sections;
}

/**
 * List grouped by spreadsheet stage/section, with a filter by purchase status.
 * Phone: one card of rows per section. Desktop (`lg`): an index of sections on the left and a table per section.
 */
export function MaterialsList({ items }: { items: ReadonlyArray<MaterialItemView> }) {
  const [filter, setFilter] = useState<Filter>("pending");
  const visible = items.filter((item) =>
    filter === "all" ? true : filter === "purchased" ? item.purchased : !item.purchased,
  );
  const allSections = groupBySection(items);
  const sections = groupBySection(visible);

  return (
    <section aria-label="Itens da lista" className="mt-6 lg:mx-4 lg:mt-0 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-x-6">
      <div
        role="radiogroup"
        aria-label="Mostrar"
        className="mx-4 grid grid-cols-3 rounded-md bg-concreto p-1 ring-1 ring-linha lg:col-span-2 lg:mx-0 lg:mb-5 lg:w-fit"
      >
        {FILTERS.map(({ id, label }) => {
          const count =
            id === "all" ? items.length : items.filter((item) => (id === "purchased" ? item.purchased : !item.purchased)).length;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={filter === id}
              onClick={() => setFilter(id)}
              className="rounded px-2 py-1.5 text-sm font-medium text-lapis hover:text-grafite aria-checked:bg-papel aria-checked:font-semibold aria-checked:text-grafite aria-checked:shadow-sm lg:min-h-9 lg:px-4"
            >
              {label} <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <nav aria-label="Seções da lista" className="hidden lg:sticky lg:top-6 lg:block">
        <ul className="space-y-1">
          {[...allSections.entries()].map(([section, list]) => {
            const bought = list.filter((item) => item.purchased).length;
            const percent = Math.round((bought / list.length) * 100);
            return (
              <li key={section}>
                <a href={`#${sectionAnchor(section)}`} className="block rounded-md px-3 py-2.5 hover:bg-papel">
                  <span className="flex justify-between gap-2 text-sm font-semibold">
                    <span className="min-w-0 truncate">{sectionTitle(section)}</span>
                    <span className="shrink-0 font-medium text-lapis tabular-nums">
                      {bought}/{list.length}
                    </span>
                  </span>
                  <span className="mt-2 block h-1 overflow-hidden rounded-full bg-linha" aria-hidden>
                    <span className="block h-full rounded-full bg-prumo" style={{ width: `${percent}%` }} />
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="min-w-0 lg:space-y-6">
        {visible.length === 0 ? (
          <p className="mx-5 mt-6 text-center text-sm text-lapis lg:mx-0 lg:mt-0 lg:rounded-lg lg:border lg:border-dashed lg:border-linha lg:p-8">
            {filter === "pending" ? "Tudo da lista já foi comprado." : "Nenhum item comprado ainda."}
          </p>
        ) : (
          [...sections.entries()].map(([section, list]) => {
            const all = allSections.get(section) ?? list;
            const bought = all.filter((item) => item.purchased).length;
            const planned = all.reduce((sum, item) => sum + (item.planned_amount ?? 0), 0);
            return (
              <div key={section} id={sectionAnchor(section)} className="mt-5 scroll-mt-6 lg:mt-0">
                <div className="flex items-baseline gap-3 px-5 lg:px-1">
                  <h3 className="flex-1 text-sm font-semibold text-lapis lg:text-lg lg:text-grafite">{sectionTitle(section)}</h3>
                  <span className="hidden text-sm text-lapis lg:inline">
                    {bought} de {all.length} comprados
                  </span>
                  {planned > 0 ? <span className="wide hidden text-sm font-bold tabular-nums lg:inline">{formatBRL(planned)}</span> : null}
                </div>
                <ul className="mx-4 mt-1.5 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-papel lg:hidden">
                  {list.map((item) => (
                    <MaterialItem key={item.id} item={item} />
                  ))}
                </ul>
                <div className="mt-2 hidden overflow-x-auto lg:block">
                  <table className="w-full table-fixed border-separate border-spacing-0 overflow-clip rounded-lg border border-linha bg-papel text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold text-lapis">
                        <th scope="col" className="w-12 border-b border-linha px-3 py-2.5">
                          <span className="sr-only">Comprado</span>
                        </th>
                        <th scope="col" className="border-b border-linha px-3 py-2.5">Item</th>
                        <th scope="col" className="w-20 border-b border-linha px-3 py-2.5 text-right">Qtd</th>
                        <th scope="col" className="w-24 border-b border-linha px-3 py-2.5 text-right">Preço un.</th>
                        <th scope="col" className="w-28 border-b border-linha px-3 py-2.5 text-right">Previsto</th>
                        <th scope="col" className="w-28 border-b border-linha px-3 py-2.5 text-right">Pago</th>
                        <th scope="col" className="w-36 border-b border-linha px-3 py-2.5">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="[&>tr:last-child>*]:border-b-0">
                      {list.map((item) => (
                        <MaterialRow key={item.id} item={item} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

/** Purchase checkbox state, optimistic, saved through the Server Action. */
function usePurchased(item: MaterialItemView) {
  const [purchased, setOptimisticPurchased] = useOptimistic(item.purchased);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle(next: boolean) {
    setError(null);
    startTransition(async () => {
      setOptimisticPurchased(next);
      const result = await togglePurchasedAction(item.projectId, item.id, next);
      if (result.error) setError(result.error);
    });
  }

  return { purchased, error, toggle };
}

function isOverBudget(item: MaterialItemView): boolean {
  return item.planned_amount !== null && item.exclusivePaid > item.planned_amount + 0.005;
}

function MaterialItem({ item }: { item: MaterialItemView }) {
  const { purchased, error, toggle } = usePurchased(item);
  const checkboxId = `purchased-${item.id}`;
  const detail = itemDetail(item);
  const overBudget = isOverBudget(item);

  return (
    <li className="flex gap-3 px-4 py-3">
      <input
        id={checkboxId}
        type="checkbox"
        checked={purchased}
        onChange={(event) => toggle(event.target.checked)}
        className="mt-1 size-5 shrink-0 accent-prumo"
        aria-describedby={`${checkboxId}-detail`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={checkboxId} className={`text-[15px] leading-snug ${purchased ? "text-lapis line-through decoration-lapis/50" : ""}`}>
            {item.description}
          </label>
          {item.planned_amount !== null ? (
            <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatAmount(item.planned_amount)}</span>
          ) : null}
        </div>
        <p id={`${checkboxId}-detail`} className="text-sm text-lapis">
          {detail === "" ? "Sem quantidade" : detail}
        </p>
        {item.exclusivePaid > 0 ? (
          <p className={`mt-0.5 text-sm font-medium ${overBudget ? "text-interdicao" : "text-prumo"}`}>
            Pago {formatBRL(item.exclusivePaid)}
            {overBudget && item.planned_amount !== null ? `, ${formatBRL(item.exclusivePaid - item.planned_amount)} acima do previsto` : ""}
          </p>
        ) : null}
        {item.sharedPurchases.map((purchase) => (
          <p key={purchase.expenseId} className="mt-0.5 text-sm text-prumo">
            Em uma compra de {formatBRL(purchase.amount)} com outros {purchase.items - 1} {purchase.items - 1 === 1 ? "item" : "itens"}
          </p>
        ))}
        {error ? (
          <p role="alert" className="mt-1 text-sm text-interdicao">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Desktop table row: the same item and checkbox, with one column per figure. */
function MaterialRow({ item }: { item: MaterialItemView }) {
  const { purchased, error, toggle } = usePurchased(item);
  const checkboxId = `purchased-row-${item.id}`;
  const overBudget = isOverBudget(item);
  const cell = "border-b border-linha px-3 py-2.5 align-middle";

  return (
    <tr className="hover:bg-concreto/60">
      <td className={cell}>
        <input
          id={checkboxId}
          type="checkbox"
          checked={purchased}
          onChange={(event) => toggle(event.target.checked)}
          className="block size-5 accent-prumo"
        />
      </td>
      <th scope="row" className={`${cell} text-left font-normal`}>
        <label htmlFor={checkboxId} className={`block text-[15px] leading-snug ${purchased ? "text-lapis line-through decoration-lapis/50" : ""}`}>
          {item.description}
        </label>
        <span className="block text-xs text-lapis">{item.supplier ?? "Sem fornecedor"}</span>
        {error ? (
          <span role="alert" className="mt-1 block text-sm text-interdicao">
            {error}
          </span>
        ) : null}
      </th>
      <td className={`${cell} text-right text-lapis tabular-nums`}>{formatQuantity(item.quantity, item.unit) ?? "—"}</td>
      <td className={`${cell} text-right text-lapis tabular-nums`}>{formatAmount(item.unit_price)}</td>
      <td className={`${cell} text-right font-semibold tabular-nums`}>{formatAmount(item.planned_amount)}</td>
      <td className={`${cell} text-right tabular-nums`}>
        {item.exclusivePaid > 0 ? (
          <span className={`font-semibold ${overBudget ? "text-interdicao" : ""}`}>{formatBRL(item.exclusivePaid)}</span>
        ) : item.sharedPurchases.length === 0 ? (
          <span className="text-lapis">—</span>
        ) : null}
        {item.sharedPurchases.map((purchase) => (
          <span key={purchase.expenseId} className="block text-xs text-lapis">
            Em compra de {formatBRL(purchase.amount)}
          </span>
        ))}
      </td>
      <td className={cell}>
        <StatusBadge purchased={purchased} item={item} />
      </td>
    </tr>
  );
}

function StatusBadge({ purchased, item }: { purchased: boolean; item: MaterialItemView }) {
  const badge = "inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold";
  if (!purchased) return <span className={`${badge} bg-concreto text-lapis`}>A comprar</span>;
  if (isOverBudget(item) && item.planned_amount !== null) {
    return <span className={`${badge} bg-interdicao-claro text-interdicao`}>Acima {formatBRL(item.exclusivePaid - item.planned_amount)}</span>;
  }
  return <span className={`${badge} bg-prumo-claro text-prumo`}>Comprado</span>;
}
