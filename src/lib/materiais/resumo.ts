/**
 * Previsto x comprado de uma obra. Puro (testável). Um gasto pode cobrir vários itens:
 * nesse caso o valor não é rateado; o item mostra que faz parte de uma compra maior.
 */

export interface MaterialResumoInput {
  id: string;
  valor_previsto: number | null;
  comprado: boolean;
  gastoIds: readonly string[];
}

export interface PagamentoItem {
  /** Soma dos gastos que cobrem só este item. */
  pagoExclusivo: number;
  /** Gastos que cobrem este e outros itens (valor total de cada um). */
  comprasCompartilhadas: { gastoId: string; valor: number; itens: number }[];
}

export interface ResumoMateriais {
  itens: number;
  comprados: number;
  totalPrevisto: number;
  itensSemValor: number;
  previstoComprados: number;
  /** Soma dos gastos aprovados ligados a algum item (cada gasto conta uma vez). */
  pagoLigado: number;
  pagamentos: ReadonlyMap<string, PagamentoItem>;
}

export function resumirMateriais(
  materiais: readonly MaterialResumoInput[],
  valorGasto: ReadonlyMap<string, number>,
): ResumoMateriais {
  const itensPorGasto = new Map<string, number>();
  for (const material of materiais) {
    for (const gastoId of material.gastoIds) itensPorGasto.set(gastoId, (itensPorGasto.get(gastoId) ?? 0) + 1);
  }

  let totalPrevisto = 0;
  let itensSemValor = 0;
  let previstoComprados = 0;
  let comprados = 0;
  const pagamentos = new Map<string, PagamentoItem>();

  for (const material of materiais) {
    if (material.valor_previsto === null) itensSemValor += 1;
    else totalPrevisto += material.valor_previsto;
    if (material.comprado) {
      comprados += 1;
      previstoComprados += material.valor_previsto ?? 0;
    }

    const pagamento: PagamentoItem = { pagoExclusivo: 0, comprasCompartilhadas: [] };
    for (const gastoId of material.gastoIds) {
      const valor = valorGasto.get(gastoId);
      if (valor === undefined) continue;
      const itens = itensPorGasto.get(gastoId) ?? 1;
      if (itens === 1) pagamento.pagoExclusivo += valor;
      else pagamento.comprasCompartilhadas.push({ gastoId, valor, itens });
    }
    pagamentos.set(material.id, pagamento);
  }

  let pagoLigado = 0;
  for (const gastoId of itensPorGasto.keys()) pagoLigado += valorGasto.get(gastoId) ?? 0;

  const arredonda = (valor: number) => Math.round(valor * 100) / 100;
  return {
    itens: materiais.length,
    comprados,
    totalPrevisto: arredonda(totalPrevisto),
    itensSemValor,
    previstoComprados: arredonda(previstoComprados),
    pagoLigado: arredonda(pagoLigado),
    pagamentos,
  };
}
