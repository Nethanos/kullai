"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Search, Sparkles, X } from "lucide-react";
import { normalizarTexto } from "@/lib/materiais/chave";

export interface MaterialOpcao {
  id: string;
  descricao: string;
  grupo: string | null;
  /** Quantidade e unidade já formatadas, ex.: "12 m²". */
  detalhe: string | null;
  comprado: boolean;
}

const MAX_RESULTADOS = 50;

/**
 * Itens da lista de materiais comprados por um gasto. Começa com a sugestão da IA;
 * o revisor remove ou adiciona por busca. Envia `itens` (ids) no formulário de aprovação.
 */
export function GastoItensField({
  opcoes,
  sugeridos,
}: {
  opcoes: ReadonlyArray<MaterialOpcao>;
  sugeridos: ReadonlyArray<string>;
}) {
  const porId = useMemo(() => new Map(opcoes.map((opcao) => [opcao.id, opcao])), [opcoes]);
  const [selecionados, setSelecionados] = useState<string[]>(() => sugeridos.filter((id) => porId.has(id)));
  const sugestaoIA = new Set(sugeridos);

  if (opcoes.length === 0) return null;

  return (
    <div>
      <p className="text-xs text-lapis">Itens da lista de materiais</p>
      {selecionados.length === 0 ? (
        <p className="mt-1 text-sm text-lapis">Nenhum item ligado. Ligue os itens que esta compra cobre.</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {selecionados.map((id) => {
            const opcao = porId.get(id);
            if (!opcao) return null;
            return (
              <li
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-prumo-claro py-1 pr-1 pl-2 text-sm text-prumo"
              >
                <input type="hidden" name="itens" value={id} />
                {sugestaoIA.has(id) ? <Sparkles className="size-3.5 shrink-0" aria-label="Sugerido pela IA" role="img" /> : null}
                <span className="truncate">{opcao.descricao}</span>
                <button
                  type="button"
                  onClick={() => setSelecionados((atual) => atual.filter((item) => item !== id))}
                  className="rounded p-0.5 hover:bg-prumo/15"
                  aria-label={`Desligar ${opcao.descricao}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ItemPicker
        opcoes={opcoes.filter((opcao) => !selecionados.includes(opcao.id))}
        onSelect={(id) => setSelecionados((atual) => [...atual, id])}
      />
    </div>
  );
}

/** Dropdown com busca para escolher um item da lista. Setas navegam, Enter escolhe, Esc fecha. */
function ItemPicker({ opcoes, onSelect }: { opcoes: ReadonlyArray<MaterialOpcao>; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const resultados = useMemo(() => {
    const termos = normalizarTexto(busca).split(" ").filter((termo) => termo !== "");
    const filtradas = opcoes.filter((opcao) => {
      const alvo = normalizarTexto(`${opcao.descricao} ${opcao.grupo ?? ""}`);
      return termos.every((termo) => alvo.includes(termo));
    });
    // Pendentes primeiro: são os candidatos naturais para uma compra nova.
    return filtradas.sort((a, b) => Number(a.comprado) - Number(b.comprado)).slice(0, MAX_RESULTADOS);
  }, [busca, opcoes]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function fechar() {
    setOpen(false);
    setBusca("");
    setAtivo(0);
    triggerRef.current?.focus();
  }

  function escolher(id: string) {
    onSelect(id);
    fechar();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      fechar();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setAtivo((index) => Math.min(index + 1, resultados.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setAtivo((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      // Não envia o formulário de aprovação ao escolher um item.
      event.preventDefault();
      const opcao = resultados[ativo];
      if (opcao) escolher(opcao.id);
    }
  }

  if (opcoes.length === 0) return null;
  const ativoId = resultados[ativo] ? `${listId}-${resultados[ativo].id}` : undefined;

  return (
    <div ref={rootRef} className="relative mt-2">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded-md py-1 text-sm font-medium text-lapis hover:text-grafite"
      >
        <Plus className="size-4" aria-hidden />
        Ligar item da lista
      </button>

      {open ? (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg bg-papel shadow-[0_18px_40px_-16px_rgb(30_36_39/0.45)] ring-1 ring-linha motion-safe:animate-dropdown-in">
          <div className="flex items-center gap-2 border-b border-linha px-3 focus-within:bg-concreto/40">
            <Search className="size-4 shrink-0 text-lapis" aria-hidden />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              autoComplete="off"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={ativoId}
              aria-label="Buscar item da lista"
              placeholder="Buscar item"
              value={busca}
              onChange={(event) => {
                setBusca(event.target.value);
                setAtivo(0);
              }}
              onKeyDown={onKeyDown}
              className="h-11 w-full border-0 bg-transparent px-0 text-[15px] outline-none focus:ring-0 focus-visible:outline-none"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Itens da lista" className="max-h-64 overflow-y-auto p-1.5">
            {resultados.length === 0 ? (
              <li className="px-3 py-2.5 text-sm text-lapis">Nenhum item encontrado.</li>
            ) : (
              resultados.map((opcao, index) => (
                <li
                  key={opcao.id}
                  id={`${listId}-${opcao.id}`}
                  role="option"
                  aria-selected={index === ativo}
                  onPointerMove={() => setAtivo(index)}
                  onClick={() => escolher(opcao.id)}
                  className="cursor-pointer rounded-md px-3 py-2 aria-selected:bg-concreto"
                >
                  <span className="block truncate text-[15px]">{opcao.descricao}</span>
                  <span className="block truncate text-xs text-lapis">
                    {[opcao.grupo, opcao.detalhe, opcao.comprado ? "já comprado" : null]
                      .filter((parte) => parte !== null)
                      .join(", ")}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
