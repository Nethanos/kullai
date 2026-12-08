"use client";

import { useOptimistic, useState, useTransition } from "react";
import { togglePurchasedAction } from "@/app/(app)/obras/[projectId]/materiais/actions";
import { formatBRL } from "@/lib/format";
import { formatAmount, itemDetail } from "@/lib/materials/format";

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

/** List grouped by spreadsheet stage/section, with a filter by purchase status. */
export function MaterialsList({ items }: { items: ReadonlyArray<MaterialItemView> }) {
  const [filter, setFilter] = useState<Filter>("pending");
  const visible = items.filter((item) =>
    filter === "all" ? true : filter === "purchased" ? item.purchased : !item.purchased,
  );

  const sections = new Map<string, MaterialItemView[]>();
  for (const item of visible) {
    const key = item.section ?? "Sem seção";
    sections.set(key, [...(sections.get(key) ?? []), item]);
  }

  return (
    <section aria-label="Itens da lista" className="mt-6 lg:mt-0">
      <div role="radiogroup" aria-label="Mostrar" className="mx-4 grid grid-cols-3 rounded-md bg-concreto p-1 ring-1 ring-linha">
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
              className="rounded px-2 py-1.5 text-sm font-medium text-lapis aria-checked:bg-papel aria-checked:text-grafite aria-checked:shadow-sm"
            >
              {label} <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="mx-5 mt-6 text-center text-sm text-lapis">
          {filter === "pending" ? "Tudo da lista já foi comprado." : "Nenhum item comprado ainda."}
        </p>
      ) : (
        [...sections.entries()].map(([section, list]) => (
          <div key={section} className="mt-5">
            <h3 className="px-5 text-sm font-semibold text-lapis">{sectionTitle(section)}</h3>
            <ul className="mx-4 mt-1.5 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-papel">
              {list.map((item) => (
                <MaterialItem key={item.id} item={item} />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

function MaterialItem({ item }: { item: MaterialItemView }) {
  const [purchased, setOptimisticPurchased] = useOptimistic(item.purchased);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const checkboxId = `purchased-${item.id}`;
  const detail = itemDetail(item);
  const overBudget = item.planned_amount !== null && item.exclusivePaid > item.planned_amount + 0.005;

  function toggle(next: boolean) {
    setError(null);
    startTransition(async () => {
      setOptimisticPurchased(next);
      const result = await togglePurchasedAction(item.projectId, item.id, next);
      if (result.error) setError(result.error);
    });
  }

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
