"use client";

import { ArrowRight } from "lucide-react";
import type { FieldChange, ListDiff } from "@/lib/materials/diff";
import { changedSelection, newSelection, removedSelection } from "@/lib/materials/diff";
import { formatAmount, formatQuantity, itemDetail } from "@/lib/materials/format";

/**
 * Body of the Triage card for a list proposal: what changes in the project's list.
 * Each change is an `accept` checkbox (checked by default); the server recomputes the diff on approval.
 */

const OPEN_UP_TO = 8;

function Section({
  title,
  count,
  description,
  children,
}: {
  title: string;
  count: number;
  description?: string;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <details open={count <= OPEN_UP_TO} className="group border-t border-linha py-2 first:border-t-0">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-1">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-lapis tabular-nums">
          {count} {count === 1 ? "item" : "itens"}
        </span>
      </summary>
      {description ? <p className="mb-1 text-xs text-lapis">{description}</p> : null}
      <ul className="space-y-0.5">{children}</ul>
    </details>
  );
}

function Checkbox({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <li>
      <label className="flex cursor-pointer gap-3 rounded-md px-1 py-1.5 hover:bg-concreto/60">
        <input type="checkbox" name="accept" value={value} defaultChecked className="mt-0.5 size-4 shrink-0 accent-grafite" />
        <span className="min-w-0 flex-1">{children}</span>
      </label>
    </li>
  );
}

function ItemName({ description, section }: { description: string; section: string | null }) {
  return (
    <span className="block text-[15px] leading-snug">
      {description}
      {section ? <span className="ml-1.5 text-xs text-lapis">{section}</span> : null}
    </span>
  );
}

const FIELD_LABEL: Record<FieldChange["field"], string> = {
  quantity: "Quantidade",
  unit_price: "Unitário",
  planned_amount: "Total",
  supplier: "Fornecedor",
};

function fieldValue(change: FieldChange, value: number | string | null, unit: string | null): string {
  if (value === null) return "—";
  if (typeof value === "string") return value;
  return change.field === "quantity" ? (formatQuantity(value, unit) ?? "—") : formatAmount(value);
}

export function MaterialsListDiff({ title, diff }: { title: string; diff: ListDiff }) {
  const removable = diff.removed.filter((removed) => !removed.locked);
  const kept = diff.removed.filter((removed) => removed.locked);
  const noChanges = diff.new.length + diff.changed.length + removable.length === 0;

  return (
    <div>
      <p className="wide text-lg leading-tight font-bold">{title}</p>
      <p className="mt-1 text-sm text-lapis">
        {noChanges
          ? "Nada muda na lista da obra: todos os itens já estão iguais."
          : "Desmarque o que não deve entrar na lista da obra."}
      </p>

      <div className="mt-3">
        <Section title="Novos" count={diff.new.length}>
          {diff.new.map((item) => (
            <Checkbox key={item.match_key} value={newSelection(item.match_key)}>
              <ItemName description={item.description} section={item.section} />
              <span className="flex justify-between gap-3 text-sm text-lapis">
                <span className="min-w-0 truncate">{itemDetail(item)}</span>
                <span className="shrink-0 font-semibold text-grafite tabular-nums">{formatAmount(item.planned_amount)}</span>
              </span>
            </Checkbox>
          ))}
        </Section>

        <Section title="Mudaram" count={diff.changed.length}>
          {diff.changed.map(({ current, proposed, changes }) => (
            <Checkbox key={current.id} value={changedSelection(current.id)}>
              <ItemName description={proposed.description} section={proposed.section} />
              {changes.map((change) => (
                <span key={change.field} className="flex flex-wrap items-center gap-x-1.5 text-sm text-lapis">
                  {FIELD_LABEL[change.field]}
                  <span className="line-through decoration-lapis/60">{fieldValue(change, change.before, current.unit)}</span>
                  <ArrowRight className="size-3.5" aria-label="para" />
                  <span className="font-semibold text-grafite">{fieldValue(change, change.after, proposed.unit)}</span>
                </span>
              ))}
            </Checkbox>
          ))}
        </Section>

        <Section title="Saem da lista" count={removable.length} description="Não estão na planilha nova.">
          {removable.map(({ current }) => (
            <Checkbox key={current.id} value={removedSelection(current.id)}>
              <ItemName description={current.description} section={current.section} />
              <span className="block text-sm text-lapis">{itemDetail(current)}</span>
            </Checkbox>
          ))}
        </Section>

        <Section
          title="Ficam mesmo fora da planilha"
          count={kept.length}
          description="Já comprados ou ligados a um gasto: continuam na lista."
        >
          {kept.map(({ current }) => (
            <li key={current.id} className="px-1 py-1.5 text-[15px] text-lapis">
              {current.description}
            </li>
          ))}
        </Section>

        <Section title="Sem mudança" count={diff.unchanged.length}>
          {diff.unchanged.map((item) => (
            <li key={item.id} className="px-1 py-1 text-sm text-lapis">
              {item.description}
            </li>
          ))}
        </Section>
      </div>
    </div>
  );
}
