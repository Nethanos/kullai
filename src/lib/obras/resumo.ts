import type { EventoRow } from "@/lib/db/eventos";

export interface TotaisGastos {
  geral: number;
  material: number;
  maoDeObra: number;
  quantidade: number;
}

/** Soma apenas gastos aprovados. */
export function calcularTotais(eventos: readonly EventoRow[]): TotaisGastos {
  const totais: TotaisGastos = { geral: 0, material: 0, maoDeObra: 0, quantidade: 0 };
  for (const evento of eventos) {
    if (evento.tipo_evento !== "gasto" || evento.status !== "aprovado") continue;
    const { valor_total, categoria } = evento.dados_extraidos;
    totais.geral += valor_total;
    totais.quantidade += 1;
    if (categoria === "material") totais.material += valor_total;
    if (categoria === "mao_de_obra") totais.maoDeObra += valor_total;
  }
  return totais;
}

export interface UsoOrcamento {
  /** Percentual consumido (pode passar de 100). */
  percentual: number;
  /** Orçamento - gasto (negativo quando estourado). */
  saldo: number;
  estourado: boolean;
}

export function usoOrcamento(gasto: number, orcamento: number | null): UsoOrcamento | null {
  if (orcamento === null || orcamento <= 0) return null;
  const saldo = orcamento - gasto;
  return { percentual: Math.round((gasto / orcamento) * 100), saldo, estourado: saldo < 0 };
}

export interface ResumoObra {
  pendentesRevisao: number;
  travasAbertas: number;
  totais: TotaisGastos;
}

export function resumirObra(eventos: readonly EventoRow[]): ResumoObra {
  let pendentesRevisao = 0;
  let travasAbertas = 0;
  for (const evento of eventos) {
    if (evento.status === "pendente_revisao") pendentesRevisao += 1;
    if (
      evento.status === "aprovado" &&
      evento.tipo_evento === "pendencia" &&
      !evento.concluido &&
      evento.dados_extraidos.trava_etapa
    ) {
      travasAbertas += 1;
    }
  }
  return { pendentesRevisao, travasAbertas, totais: calcularTotais(eventos) };
}
