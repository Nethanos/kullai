import type { EventRow } from "@/lib/db/events";

export interface ExpenseTotals {
  total: number;
  material: number;
  labor: number;
  count: number;
}

/** Sums only approved expenses. */
export function calculateTotals(events: readonly EventRow[]): ExpenseTotals {
  const totals: ExpenseTotals = { total: 0, material: 0, labor: 0, count: 0 };
  for (const event of events) {
    if (event.event_type !== "expense" || event.status !== "approved") continue;
    const { total_amount, category } = event.extracted_data;
    totals.total += total_amount;
    totals.count += 1;
    if (category === "material") totals.material += total_amount;
    if (category === "labor") totals.labor += total_amount;
  }
  return totals;
}

export interface BudgetUsage {
  /** Percentage consumed (can exceed 100). */
  percent: number;
  /** Budget - spent (negative when over budget). */
  balance: number;
  overBudget: boolean;
}

export function budgetUsage(spent: number, budget: number | null): BudgetUsage | null {
  if (budget === null || budget <= 0) return null;
  const balance = budget - spent;
  return { percent: Math.round((spent / budget) * 100), balance, overBudget: balance < 0 };
}

export interface ProjectSummary {
  pendingReview: number;
  openBlockers: number;
  totals: ExpenseTotals;
}

export function summarizeProject(events: readonly EventRow[]): ProjectSummary {
  let pendingReview = 0;
  let openBlockers = 0;
  for (const event of events) {
    if (event.status === "pending_review") pendingReview += 1;
    if (
      event.status === "approved" &&
      event.event_type === "task" &&
      !event.done &&
      event.extracted_data.blocks_stage
    ) {
      openBlockers += 1;
    }
  }
  return { pendingReview, openBlockers, totals: calculateTotals(events) };
}
