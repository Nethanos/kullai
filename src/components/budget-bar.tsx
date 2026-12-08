import { formatBRL } from "@/lib/format";
import type { BudgetUsage } from "@/lib/projects/summary";

/** Budget consumption bar. `tone="dark"` for use on the graphite card. */
export function BudgetBar({
  usage,
  budget,
  tone,
}: {
  usage: BudgetUsage;
  budget: number;
  tone: "dark" | "light";
}) {
  const width = Math.min(usage.percent, 100);
  const track = tone === "dark" ? "bg-papel/15" : "bg-concreto";
  const fill = usage.overBudget ? "bg-interdicao" : tone === "dark" ? "bg-papel" : "bg-prumo";
  const secondary = tone === "dark" ? "text-papel/70" : "text-lapis";

  return (
    <div>
      <div
        role="meter"
        aria-label="Orçamento consumido"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${usage.percent}% do orçamento`}
        className={`h-2 overflow-hidden rounded-full ${track}`}
      >
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${width}%` }} />
      </div>
      <div className={`mt-1.5 flex justify-between gap-3 text-xs ${secondary}`}>
        <span>
          {usage.percent}% de {formatBRL(budget)}
        </span>
        <span className={usage.overBudget ? "font-semibold text-interdicao" : undefined}>
          {usage.overBudget ? `Estourou ${formatBRL(-usage.balance)}` : `Saldo ${formatBRL(usage.balance)}`}
        </span>
      </div>
    </div>
  );
}
