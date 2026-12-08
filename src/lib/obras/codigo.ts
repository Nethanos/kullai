/** Código de vínculo grupo→obra: `OBRA-` + 6 caracteres sem ambíguos (sem I, O, 0, 1). */
export const CODIGO_VINCULO_PATTERN = /\bOBRA-([A-HJ-NP-Z2-9]{6})\b/i;

/** Extrai o código de vínculo de uma mensagem (case-insensitive), normalizado em maiúsculas. */
export function extractCodigoVinculo(text: string | null): string | null {
  if (!text) return null;
  const match = CODIGO_VINCULO_PATTERN.exec(text);
  return match?.[1] ? `OBRA-${match[1].toUpperCase()}` : null;
}
