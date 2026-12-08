import { PROJECT_TIMEZONE, daysBetween } from "./dates";
import type { ExpenseCategory } from "./extraction/constants";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(value: number): string {
  return brl.format(value);
}

const decimalInput = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Value for an editable field: `1250.5` → `"1.250,50"` (read back by `parseDecimalInput`). */
export function formatDecimalInput(value: number): string {
  return decimalInput.format(value);
}

/**
 * Parses a value typed in pt-BR or en: `"1.250,50"`, `"1250,5"`, `"1250.50"`, `"R$ 80"`.
 * Returns `null` if it is not a number.
 */
export function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,-]/g, "");
  if (cleaned === "") return null;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short" });
const weekdayDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const timeOnly = new Intl.DateTimeFormat("pt-BR", {
  timeZone: PROJECT_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
});
const dayMonthTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: PROJECT_TIMEZONE,
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function isoDateToUtc(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

/** `2026-12-11` → `11 de dez.` */
export function formatShortDate(isoDate: string): string {
  return shortDate.format(isoDateToUtc(isoDate));
}

/** `2026-12-11` → `sexta-feira, 11 de dezembro` */
export function formatLongDate(isoDate: string): string {
  return weekdayDate.format(isoDateToUtc(isoDate));
}

/** File size: `240 KB`, `1,8 MB`. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Per-day section title: `Sexta-feira, 11 de dezembro`. */
export function formatDayTitle(isoDate: string): string {
  const text = formatLongDate(isoDate);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Database timestamp → `14:32` in the project's time zone. */
export function formatTime(timestamp: string): string {
  return timeOnly.format(new Date(timestamp));
}

/** Database timestamp → `06 de dez., 14:32` in the project's time zone. */
export function formatDateTime(timestamp: string): string {
  return dayMonthTime.format(new Date(timestamp));
}

export type DueStatus = { tone: "overdue" | "today" | "soon" | "future"; label: string };

/** Status of a due date relative to today (the project's local date). */
export function dueStatus(dueDate: string, today: string): DueStatus {
  const diff = daysBetween(today, dueDate);
  if (diff < 0) {
    const days = -diff;
    return { tone: "overdue", label: days === 1 ? "Atrasado 1 dia" : `Atrasado ${days} dias` };
  }
  if (diff === 0) return { tone: "today", label: "Vence hoje" };
  if (diff === 1) return { tone: "soon", label: "Vence amanhã" };
  if (diff <= 3) return { tone: "soon", label: `Vence em ${diff} dias` };
  return { tone: "future", label: `Vence em ${diff} dias` };
}

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  material: "Material",
  labor: "Mão de obra",
  fees_shipping: "Taxas e frete",
  other: "Outros",
};
