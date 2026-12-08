import { formatBRL } from "@/lib/format";

const quantidadeFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** "12 m²", "1,5 sc", "3" ou `null` sem quantidade. */
export function formatQuantidade(quantidade: number | null, unidade: string | null): string | null {
  if (quantidade === null) return unidade;
  const numero = quantidadeFormatter.format(quantidade);
  return unidade ? `${numero} ${unidade}` : numero;
}

/** Valor em reais ou travessão para ausente. */
export function formatValor(valor: number | null): string {
  return valor === null ? "—" : formatBRL(valor);
}

/** Linha secundária de um item: quantidade, unitário e fornecedor, só o que existir. */
export function detalheItem(item: {
  quantidade: number | null;
  unidade: string | null;
  preco_unitario: number | null;
  fornecedor: string | null;
}): string {
  const partes = [
    formatQuantidade(item.quantidade, item.unidade),
    item.preco_unitario === null ? null : `${formatBRL(item.preco_unitario)} cada`,
    item.fornecedor,
  ].filter((parte) => parte !== null);
  return partes.join(", ");
}
