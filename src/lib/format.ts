import { OBRA_TIMEZONE, daysBetween } from "./dates";
import type { CategoriaGasto } from "./extraction/constants";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(value: number): string {
  return brl.format(value);
}

const decimalInput = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Valor para campo editável: `1250.5` → `"1.250,50"` (lido de volta por `parseDecimalInput`). */
export function formatDecimalInput(value: number): string {
  return decimalInput.format(value);
}

/**
 * Converte valor digitado em pt-BR ou en: `"1.250,50"`, `"1250,5"`, `"1250.50"`, `"R$ 80"`.
 * Retorna `null` se não for um número.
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
  timeZone: OBRA_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
});
const dayMonthTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OBRA_TIMEZONE,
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

/** Tamanho de arquivo: `240 KB`, `1,8 MB`. */
export function formatTamanho(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Título de seção por dia: `Sexta-feira, 11 de dezembro`. */
export function formatDiaTitulo(isoDate: string): string {
  const texto = formatLongDate(isoDate);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Timestamp do banco → `14:32` no fuso da obra. */
export function formatTime(timestamp: string): string {
  return timeOnly.format(new Date(timestamp));
}

/** Timestamp do banco → `06 de dez., 14:32` no fuso da obra. */
export function formatDateTime(timestamp: string): string {
  return dayMonthTime.format(new Date(timestamp));
}

export type PrazoStatus = { tone: "atrasado" | "hoje" | "proximo" | "futuro"; label: string };

/** Situação de um prazo em relação a hoje (data local da obra). */
export function prazoStatus(prazo: string, today: string): PrazoStatus {
  const diff = daysBetween(today, prazo);
  if (diff < 0) {
    const dias = -diff;
    return { tone: "atrasado", label: dias === 1 ? "Atrasado 1 dia" : `Atrasado ${dias} dias` };
  }
  if (diff === 0) return { tone: "hoje", label: "Vence hoje" };
  if (diff === 1) return { tone: "proximo", label: "Vence amanhã" };
  if (diff <= 3) return { tone: "proximo", label: `Vence em ${diff} dias` };
  return { tone: "futuro", label: `Vence em ${diff} dias` };
}

export const CATEGORIA_LABEL: Record<CategoriaGasto, string> = {
  material: "Material",
  mao_de_obra: "Mão de obra",
  taxa_frete: "Taxas e frete",
  outros: "Outros",
};
