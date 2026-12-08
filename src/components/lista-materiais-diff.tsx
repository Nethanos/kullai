"use client";

import { ArrowRight } from "lucide-react";
import type { DiffLista, MudancaCampo } from "@/lib/materiais/diff";
import { selecaoAlterado, selecaoNovo, selecaoRemovido } from "@/lib/materiais/diff";
import { detalheItem, formatQuantidade, formatValor } from "@/lib/materiais/format";

/**
 * Corpo do card de Triagem de uma proposta de lista: o que muda na lista da obra.
 * Cada mudança é um checkbox `aceitar` (marcado por padrão); o servidor recalcula o diff ao aprovar.
 */

const ABRIR_ATE = 8;

function Secao({
  titulo,
  quantidade,
  descricao,
  children,
}: {
  titulo: string;
  quantidade: number;
  descricao?: string;
  children: React.ReactNode;
}) {
  if (quantidade === 0) return null;
  return (
    <details open={quantidade <= ABRIR_ATE} className="group border-t border-linha py-2 first:border-t-0">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-1">
        <span className="font-semibold">{titulo}</span>
        <span className="text-sm text-lapis tabular-nums">
          {quantidade} {quantidade === 1 ? "item" : "itens"}
        </span>
      </summary>
      {descricao ? <p className="mb-1 text-xs text-lapis">{descricao}</p> : null}
      <ul className="space-y-0.5">{children}</ul>
    </details>
  );
}

function Checkbox({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <li>
      <label className="flex cursor-pointer gap-3 rounded-md px-1 py-1.5 hover:bg-concreto/60">
        <input type="checkbox" name="aceitar" value={value} defaultChecked className="mt-0.5 size-4 shrink-0 accent-grafite" />
        <span className="min-w-0 flex-1">{children}</span>
      </label>
    </li>
  );
}

function NomeItem({ descricao, grupo }: { descricao: string; grupo: string | null }) {
  return (
    <span className="block text-[15px] leading-snug">
      {descricao}
      {grupo ? <span className="ml-1.5 text-xs text-lapis">{grupo}</span> : null}
    </span>
  );
}

const CAMPO_LABEL: Record<MudancaCampo["campo"], string> = {
  quantidade: "Quantidade",
  preco_unitario: "Unitário",
  valor_previsto: "Total",
  fornecedor: "Fornecedor",
};

function valorCampo(mudanca: MudancaCampo, valor: number | string | null, unidade: string | null): string {
  if (valor === null) return "—";
  if (typeof valor === "string") return valor;
  return mudanca.campo === "quantidade" ? (formatQuantidade(valor, unidade) ?? "—") : formatValor(valor);
}

export function ListaMateriaisDiff({ titulo, diff }: { titulo: string; diff: DiffLista }) {
  const removiveis = diff.removidos.filter((removido) => !removido.bloqueado);
  const mantidos = diff.removidos.filter((removido) => removido.bloqueado);
  const semMudancas = diff.novos.length + diff.alterados.length + removiveis.length === 0;

  return (
    <div>
      <p className="wide text-lg leading-tight font-bold">{titulo}</p>
      <p className="mt-1 text-sm text-lapis">
        {semMudancas
          ? "Nada muda na lista da obra: todos os itens já estão iguais."
          : "Desmarque o que não deve entrar na lista da obra."}
      </p>

      <div className="mt-3">
        <Secao titulo="Novos" quantidade={diff.novos.length}>
          {diff.novos.map((item) => (
            <Checkbox key={item.chave} value={selecaoNovo(item.chave)}>
              <NomeItem descricao={item.descricao} grupo={item.grupo} />
              <span className="flex justify-between gap-3 text-sm text-lapis">
                <span className="min-w-0 truncate">{detalheItem(item)}</span>
                <span className="shrink-0 font-semibold text-grafite tabular-nums">{formatValor(item.valor_previsto)}</span>
              </span>
            </Checkbox>
          ))}
        </Secao>

        <Secao titulo="Mudaram" quantidade={diff.alterados.length}>
          {diff.alterados.map(({ atual, proposto, mudancas }) => (
            <Checkbox key={atual.id} value={selecaoAlterado(atual.id)}>
              <NomeItem descricao={proposto.descricao} grupo={proposto.grupo} />
              {mudancas.map((mudanca) => (
                <span key={mudanca.campo} className="flex flex-wrap items-center gap-x-1.5 text-sm text-lapis">
                  {CAMPO_LABEL[mudanca.campo]}
                  <span className="line-through decoration-lapis/60">{valorCampo(mudanca, mudanca.antes, atual.unidade)}</span>
                  <ArrowRight className="size-3.5" aria-label="para" />
                  <span className="font-semibold text-grafite">{valorCampo(mudanca, mudanca.depois, proposto.unidade)}</span>
                </span>
              ))}
            </Checkbox>
          ))}
        </Secao>

        <Secao titulo="Saem da lista" quantidade={removiveis.length} descricao="Não estão na planilha nova.">
          {removiveis.map(({ atual }) => (
            <Checkbox key={atual.id} value={selecaoRemovido(atual.id)}>
              <NomeItem descricao={atual.descricao} grupo={atual.grupo} />
              <span className="block text-sm text-lapis">{detalheItem(atual)}</span>
            </Checkbox>
          ))}
        </Secao>

        <Secao
          titulo="Ficam mesmo fora da planilha"
          quantidade={mantidos.length}
          descricao="Já comprados ou ligados a um gasto: continuam na lista."
        >
          {mantidos.map(({ atual }) => (
            <li key={atual.id} className="px-1 py-1.5 text-[15px] text-lapis">
              {atual.descricao}
            </li>
          ))}
        </Secao>

        <Secao titulo="Sem mudança" quantidade={diff.iguais.length}>
          {diff.iguais.map((item) => (
            <li key={item.id} className="px-1 py-1 text-sm text-lapis">
              {item.descricao}
            </li>
          ))}
        </Secao>
      </div>
    </div>
  );
}
