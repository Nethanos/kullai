/**
 * Identity of a materials list item across spreadsheet versions:
 * section + description + unit, without accents, case-insensitive and with collapsed spaces.
 * No dependencies: used on the server and in tests.
 */

const UNITS: Readonly<Record<string, string>> = {
  m2: "m²",
  "m^2": "m²",
  m3: "m³",
  "m^3": "m³",
  un: "un",
  und: "un",
  unid: "un",
  unidade: "un",
  unidades: "un",
  pc: "pc",
  pca: "pc",
  peca: "pc",
  pecas: "pc",
  pcs: "pc",
  sc: "sc",
  saco: "sc",
  sacos: "sc",
  cx: "cx",
  caixa: "cx",
  caixas: "cx",
  lt: "l",
  litro: "l",
  litros: "l",
  mt: "m",
  metro: "m",
  metros: "m",
  ml: "ml",
  kg: "kg",
  rl: "rl",
  rolo: "rl",
  rolos: "rl",
  br: "br",
  barra: "br",
  barras: "br",
  gl: "gl",
  galao: "gl",
};

/** Lowercase, no accents, collapsed spaces. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUnit(unit: string | null): string {
  if (unit === null) return "";
  const base = normalizeText(unit).replace(/\.$/, "");
  return UNITS[base] ?? base;
}

export function materialMatchKey(item: { section: string | null; description: string; unit: string | null }): string {
  return [normalizeText(item.section ?? ""), normalizeText(item.description), normalizeUnit(item.unit)].join("|");
}
