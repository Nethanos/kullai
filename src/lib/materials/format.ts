import { formatBRL } from "@/lib/format";

const quantityFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** "12 m²", "1,5 sc", "3" or `null` without quantity. */
export function formatQuantity(quantity: number | null, unit: string | null): string | null {
  if (quantity === null) return unit;
  const number = quantityFormatter.format(quantity);
  return unit ? `${number} ${unit}` : number;
}

/** Amount in reais, or a dash when missing. */
export function formatAmount(amount: number | null): string {
  return amount === null ? "—" : formatBRL(amount);
}

/** Secondary line of an item: quantity, unit price and supplier, only what exists. */
export function itemDetail(item: {
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  supplier: string | null;
}): string {
  const parts = [
    formatQuantity(item.quantity, item.unit),
    item.unit_price === null ? null : `${formatBRL(item.unit_price)} cada`,
    item.supplier,
  ].filter((part) => part !== null);
  return parts.join(", ");
}
