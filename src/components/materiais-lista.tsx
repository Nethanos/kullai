"use client";

import { useOptimistic, useState, useTransition } from "react";
import { alternarCompradoAction } from "@/app/(app)/obras/[obraId]/materiais/actions";
import { formatBRL } from "@/lib/format";
import { detalheItem, formatValor } from "@/lib/materiais/format";

export interface MaterialItemView {
  id: string;
  obraId: string;
  grupo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  preco_unitario: number | null;
  valor_previsto: number | null;
  fornecedor: string | null;
  comprado: boolean;
  pagoExclusivo: number;
  comprasCompartilhadas: { gastoId: string; valor: number; itens: number }[];
}

const FILTROS = [
  { id: "pendentes", label: "A comprar" },
  { id: "comprados", label: "Comprados" },
  { id: "todos", label: "Todos" },
] as const;

type Filtro = (typeof FILTROS)[number]["id"];

/** Seção vinda da planilha em caixa alta (`ILUMINAÇÃO`) aparece como `Iluminação`; o resto fica como veio. */
function tituloDeSecao(grupo: string): string {
  if (grupo !== grupo.toLocaleUpperCase("pt-BR") || grupo === grupo.toLocaleLowerCase("pt-BR")) return grupo;
  const minusculo = grupo.toLocaleLowerCase("pt-BR");
  return minusculo.charAt(0).toLocaleUpperCase("pt-BR") + minusculo.slice(1);
}

/** Lista agrupada por etapa/seção da planilha, com filtro por situação de compra. */
export function MateriaisLista({ itens }: { itens: ReadonlyArray<MaterialItemView> }) {
  const [filtro, setFiltro] = useState<Filtro>("pendentes");
  const visiveis = itens.filter((item) =>
    filtro === "todos" ? true : filtro === "comprados" ? item.comprado : !item.comprado,
  );

  const grupos = new Map<string, MaterialItemView[]>();
  for (const item of visiveis) {
    const chave = item.grupo ?? "Sem seção";
    grupos.set(chave, [...(grupos.get(chave) ?? []), item]);
  }

  return (
    <section aria-label="Itens da lista" className="mt-6">
      <div role="radiogroup" aria-label="Mostrar" className="mx-4 grid grid-cols-3 rounded-md bg-concreto p-1 ring-1 ring-linha">
        {FILTROS.map(({ id, label }) => {
          const quantidade =
            id === "todos" ? itens.length : itens.filter((item) => (id === "comprados" ? item.comprado : !item.comprado)).length;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={filtro === id}
              onClick={() => setFiltro(id)}
              className="rounded px-2 py-1.5 text-sm font-medium text-lapis aria-checked:bg-papel aria-checked:text-grafite aria-checked:shadow-sm"
            >
              {label} <span className="tabular-nums">{quantidade}</span>
            </button>
          );
        })}
      </div>

      {visiveis.length === 0 ? (
        <p className="mx-5 mt-6 text-center text-sm text-lapis">
          {filtro === "pendentes" ? "Tudo da lista já foi comprado." : "Nenhum item comprado ainda."}
        </p>
      ) : (
        [...grupos.entries()].map(([grupo, lista]) => (
          <div key={grupo} className="mt-5">
            <h3 className="px-5 text-sm font-semibold text-lapis">{tituloDeSecao(grupo)}</h3>
            <ul className="mx-4 mt-1.5 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-papel">
              {lista.map((item) => (
                <MaterialItem key={item.id} item={item} />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

function MaterialItem({ item }: { item: MaterialItemView }) {
  const [comprado, setCompradoOtimista] = useOptimistic(item.comprado);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const checkboxId = `comprado-${item.id}`;
  const detalhe = detalheItem(item);
  const estourou = item.valor_previsto !== null && item.pagoExclusivo > item.valor_previsto + 0.005;

  function toggle(next: boolean) {
    setError(null);
    startTransition(async () => {
      setCompradoOtimista(next);
      const result = await alternarCompradoAction(item.obraId, item.id, next);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li className="flex gap-3 px-4 py-3">
      <input
        id={checkboxId}
        type="checkbox"
        checked={comprado}
        onChange={(event) => toggle(event.target.checked)}
        className="mt-1 size-5 shrink-0 accent-prumo"
        aria-describedby={`${checkboxId}-detalhe`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={checkboxId} className={`text-[15px] leading-snug ${comprado ? "text-lapis line-through decoration-lapis/50" : ""}`}>
            {item.descricao}
          </label>
          {item.valor_previsto !== null ? (
            <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatValor(item.valor_previsto)}</span>
          ) : null}
        </div>
        <p id={`${checkboxId}-detalhe`} className="text-sm text-lapis">
          {detalhe === "" ? "Sem quantidade" : detalhe}
        </p>
        {item.pagoExclusivo > 0 ? (
          <p className={`mt-0.5 text-sm font-medium ${estourou ? "text-interdicao" : "text-prumo"}`}>
            Pago {formatBRL(item.pagoExclusivo)}
            {estourou && item.valor_previsto !== null ? `, ${formatBRL(item.pagoExclusivo - item.valor_previsto)} acima do previsto` : ""}
          </p>
        ) : null}
        {item.comprasCompartilhadas.map((compra) => (
          <p key={compra.gastoId} className="mt-0.5 text-sm text-prumo">
            Em uma compra de {formatBRL(compra.valor)} com outros {compra.itens - 1} {compra.itens - 1 === 1 ? "item" : "itens"}
          </p>
        ))}
        {error ? (
          <p role="alert" className="mt-1 text-sm text-interdicao">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
}
