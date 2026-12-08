/**
 * Identidade de um item da lista de materiais entre versões da planilha:
 * grupo + descrição + unidade, sem acento, sem caixa e com espaços colapsados.
 * Sem dependências: usado no servidor e em testes.
 */

const UNIDADES: Readonly<Record<string, string>> = {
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

/** Minúsculas, sem acento, espaços colapsados. */
export function normalizarTexto(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizarUnidade(unidade: string | null): string {
  if (unidade === null) return "";
  const base = normalizarTexto(unidade).replace(/\.$/, "");
  return UNIDADES[base] ?? base;
}

export function chaveMaterial(item: { grupo: string | null; descricao: string; unidade: string | null }): string {
  return [normalizarTexto(item.grupo ?? ""), normalizarTexto(item.descricao), normalizarUnidade(item.unidade)].join("|");
}
