/**
 * Planned vs purchased for a project. Pure (testable). One expense can cover several items:
 * in that case the amount is not split; the item shows it is part of a larger purchase.
 */

export interface MaterialSummaryInput {
  id: string;
  planned_amount: number | null;
  purchased: boolean;
  expenseIds: readonly string[];
}

export interface ItemPayment {
  /** Sum of the expenses that cover only this item. */
  exclusivePaid: number;
  /** Expenses that cover this and other items (total amount of each). */
  sharedPurchases: { expenseId: string; amount: number; items: number }[];
}

export interface MaterialsSummary {
  items: number;
  purchased: number;
  totalPlanned: number;
  itemsWithoutAmount: number;
  plannedPurchased: number;
  /** Sum of the approved expenses linked to some item (each expense counts once). */
  linkedPaid: number;
  payments: ReadonlyMap<string, ItemPayment>;
}

export function summarizeMaterials(
  materials: readonly MaterialSummaryInput[],
  expenseAmounts: ReadonlyMap<string, number>,
): MaterialsSummary {
  const itemsPerExpense = new Map<string, number>();
  for (const material of materials) {
    for (const expenseId of material.expenseIds) itemsPerExpense.set(expenseId, (itemsPerExpense.get(expenseId) ?? 0) + 1);
  }

  let totalPlanned = 0;
  let itemsWithoutAmount = 0;
  let plannedPurchased = 0;
  let purchased = 0;
  const payments = new Map<string, ItemPayment>();

  for (const material of materials) {
    if (material.planned_amount === null) itemsWithoutAmount += 1;
    else totalPlanned += material.planned_amount;
    if (material.purchased) {
      purchased += 1;
      plannedPurchased += material.planned_amount ?? 0;
    }

    const payment: ItemPayment = { exclusivePaid: 0, sharedPurchases: [] };
    for (const expenseId of material.expenseIds) {
      const amount = expenseAmounts.get(expenseId);
      if (amount === undefined) continue;
      const items = itemsPerExpense.get(expenseId) ?? 1;
      if (items === 1) payment.exclusivePaid += amount;
      else payment.sharedPurchases.push({ expenseId, amount, items });
    }
    payments.set(material.id, payment);
  }

  let linkedPaid = 0;
  for (const expenseId of itemsPerExpense.keys()) linkedPaid += expenseAmounts.get(expenseId) ?? 0;

  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    items: materials.length,
    purchased,
    totalPlanned: round(totalPlanned),
    itemsWithoutAmount,
    plannedPurchased: round(plannedPurchased),
    linkedPaid: round(linkedPaid),
    payments,
  };
}
