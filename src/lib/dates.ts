/** Fuso horário de referência da obra para datas relativas e exibição. */
export const OBRA_TIMEZONE = "America/Sao_Paulo";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: OBRA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data local (YYYY-MM-DD) no fuso da obra. */
export function localDate(instant: Date): string {
  return isoDateFormatter.format(instant);
}

/** Diferença em dias entre duas datas `YYYY-MM-DD` (b - a). */
export function daysBetween(a: string, b: string): number {
  const toUtc = (value: string) => Date.parse(`${value}T00:00:00Z`);
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Agrupa registros (já em ordem decrescente) pelo dia local de `created_at`. */
export function agruparPorDia<T extends { created_at: string }>(itens: readonly T[]): Array<{ dia: string; itens: T[] }> {
  const grupos: Array<{ dia: string; itens: T[] }> = [];
  for (const item of itens) {
    const dia = localDate(new Date(item.created_at));
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.dia === dia) {
      ultimo.itens.push(item);
    } else {
      grupos.push({ dia, itens: [item] });
    }
  }
  return grupos;
}
