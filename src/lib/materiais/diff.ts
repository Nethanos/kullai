import type { ItemLista } from "@/lib/extraction/schema";
import { chaveMaterial, normalizarTexto } from "./chave";

/**
 * Diferenças entre a lista atual de materiais da obra e uma proposta (planilha nova).
 * Função pura: roda no servidor ao exibir a Triagem e de novo ao aprovar (o cliente só
 * envia quais chaves aceitar; o diff nunca vem do cliente).
 */

export interface MaterialAtual {
  id: string;
  chave: string;
  grupo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  preco_unitario: number | null;
  valor_previsto: number | null;
  fornecedor: string | null;
  comprado: boolean;
  /** Ligado a algum gasto (nunca é removido). */
  ligado_a_gasto: boolean;
}

/** Item proposto, já com a chave e os nomes de coluna de `materiais`. (type: serializável como Json no RPC) */
export type MaterialProposto = {
  chave: string;
  grupo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  preco_unitario: number | null;
  valor_previsto: number | null;
  fornecedor: string | null;
};

export type CampoComparado = "quantidade" | "preco_unitario" | "valor_previsto" | "fornecedor";

export interface MudancaCampo {
  campo: CampoComparado;
  antes: number | string | null;
  depois: number | string | null;
}

export interface DiffLista {
  novos: MaterialProposto[];
  alterados: { atual: MaterialAtual; proposto: MaterialProposto; mudancas: MudancaCampo[] }[];
  /** `bloqueado`: comprado ou ligado a gasto, fica na lista mesmo fora da planilha. */
  removidos: { atual: MaterialAtual; bloqueado: boolean }[];
  iguais: MaterialAtual[];
}

const somaOuNull = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : Math.round((a + b) * 1000) / 1000;

/** Converte itens da IA em propostas, somando duplicatas da mesma chave (mesmo item repetido na planilha). */
export function consolidarItens(itens: readonly ItemLista[]): MaterialProposto[] {
  const porChave = new Map<string, MaterialProposto>();
  for (const item of itens) {
    const proposto: MaterialProposto = {
      chave: chaveMaterial(item),
      grupo: item.grupo,
      descricao: item.descricao,
      unidade: item.unidade,
      quantidade: item.quantidade,
      preco_unitario: item.preco_unitario,
      valor_previsto: item.valor_total,
      fornecedor: item.fornecedor,
    };
    const existente = porChave.get(proposto.chave);
    if (existente) {
      existente.quantidade = somaOuNull(existente.quantidade, proposto.quantidade);
      existente.valor_previsto = somaOuNull(existente.valor_previsto, proposto.valor_previsto);
      existente.preco_unitario ??= proposto.preco_unitario;
      existente.fornecedor ??= proposto.fornecedor;
    } else {
      porChave.set(proposto.chave, proposto);
    }
  }
  return [...porChave.values()];
}

function iguaisNumero(a: number | null, b: number | null, tolerancia: number): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < tolerancia;
}

function mudancas(atual: MaterialAtual, proposto: MaterialProposto): MudancaCampo[] {
  const lista: MudancaCampo[] = [];
  if (!iguaisNumero(atual.quantidade, proposto.quantidade, 0.0005)) {
    lista.push({ campo: "quantidade", antes: atual.quantidade, depois: proposto.quantidade });
  }
  if (!iguaisNumero(atual.preco_unitario, proposto.preco_unitario, 0.005)) {
    lista.push({ campo: "preco_unitario", antes: atual.preco_unitario, depois: proposto.preco_unitario });
  }
  if (!iguaisNumero(atual.valor_previsto, proposto.valor_previsto, 0.005)) {
    lista.push({ campo: "valor_previsto", antes: atual.valor_previsto, depois: proposto.valor_previsto });
  }
  if ((atual.fornecedor ?? "").trim().toLowerCase() !== (proposto.fornecedor ?? "").trim().toLowerCase()) {
    lista.push({ campo: "fornecedor", antes: atual.fornecedor, depois: proposto.fornecedor });
  }
  return lista;
}

/**
 * Mesmo item (mesma chave) com grafia diferente na planilha nova, ex.: "ELÉTRICA" x "Elétrica":
 * mantém nome, grupo e unidade da lista atual para não criar seções duplicadas nem mudanças falsas.
 * Fornecedor ausente na planilha nova significa "não informado", não "remover".
 */
function herdarDoAtual(proposto: MaterialProposto, atual: MaterialAtual): MaterialProposto {
  return {
    ...proposto,
    grupo: atual.grupo,
    descricao: atual.descricao,
    unidade: atual.unidade,
    fornecedor: proposto.fornecedor ?? atual.fornecedor,
  };
}

export function diffLista(atuais: readonly MaterialAtual[], itens: readonly ItemLista[]): DiffLista {
  const atuaisPorChave = new Map(atuais.map((material) => [material.chave, material]));
  // Grafia dos grupos já usada na lista, para itens novos entrarem na mesma seção.
  const grupos = new Map(
    atuais.flatMap((material) => (material.grupo === null ? [] : [[normalizarTexto(material.grupo), material.grupo] as const])),
  );
  const propostos = consolidarItens(itens).map((proposto) => {
    const atual = atuaisPorChave.get(proposto.chave);
    if (atual) return herdarDoAtual(proposto, atual);
    const grupo = proposto.grupo === null ? null : (grupos.get(normalizarTexto(proposto.grupo)) ?? proposto.grupo);
    return { ...proposto, grupo };
  });
  const chavesPropostas = new Set(propostos.map((item) => item.chave));

  const diff: DiffLista = { novos: [], alterados: [], removidos: [], iguais: [] };
  for (const proposto of propostos) {
    const atual = atuaisPorChave.get(proposto.chave);
    if (!atual) {
      diff.novos.push(proposto);
      continue;
    }
    const lista = mudancas(atual, proposto);
    if (lista.length > 0) diff.alterados.push({ atual, proposto, mudancas: lista });
    else diff.iguais.push(atual);
  }
  for (const atual of atuais) {
    if (!chavesPropostas.has(atual.chave)) {
      diff.removidos.push({ atual, bloqueado: atual.comprado || atual.ligado_a_gasto });
    }
  }
  return diff;
}

/** Chave de seleção de cada mudança na Triagem (checkbox). */
export const selecaoNovo = (chave: string) => `novo:${chave}`;
export const selecaoAlterado = (id: string) => `alt:${id}`;
export const selecaoRemovido = (id: string) => `rm:${id}`;

export interface AplicacaoLista {
  novos: MaterialProposto[];
  alterados: (Omit<MaterialProposto, "chave"> & { id: string })[];
  remover: string[];
}

/** Só as mudanças aceitas pelo revisor. Removidos bloqueados nunca entram. */
export function aplicacaoSelecionada(diff: DiffLista, aceitas: ReadonlySet<string>): AplicacaoLista {
  return {
    novos: diff.novos.filter((item) => aceitas.has(selecaoNovo(item.chave))),
    alterados: diff.alterados
      .filter(({ atual }) => aceitas.has(selecaoAlterado(atual.id)))
      .map(({ atual, proposto }) => ({
        id: atual.id,
        grupo: proposto.grupo,
        descricao: proposto.descricao,
        unidade: proposto.unidade,
        quantidade: proposto.quantidade,
        preco_unitario: proposto.preco_unitario,
        valor_previsto: proposto.valor_previsto,
        fornecedor: proposto.fornecedor,
      })),
    remover: diff.removidos
      .filter(({ atual, bloqueado }) => !bloqueado && aceitas.has(selecaoRemovido(atual.id)))
      .map(({ atual }) => atual.id),
  };
}

/** Todas as mudanças, como se o revisor aceitasse tudo (aprovação automática). Removidos bloqueados nunca entram. */
export function aplicacaoCompleta(diff: DiffLista): AplicacaoLista {
  const todas = new Set([
    ...diff.novos.map((item) => selecaoNovo(item.chave)),
    ...diff.alterados.map(({ atual }) => selecaoAlterado(atual.id)),
    ...diff.removidos.map(({ atual }) => selecaoRemovido(atual.id)),
  ]);
  return aplicacaoSelecionada(diff, todas);
}
