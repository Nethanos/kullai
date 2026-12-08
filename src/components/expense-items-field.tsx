"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Search, Sparkles, X } from "lucide-react";
import { normalizeText } from "@/lib/materials/match-key";

export interface MaterialOption {
  id: string;
  description: string;
  section: string | null;
  /** Quantity and unit already formatted, e.g. "12 m²". */
  detail: string | null;
  purchased: boolean;
}

const MAX_RESULTS = 50;

/**
 * Materials list items bought by an expense. Starts with the AI suggestion;
 * the reviewer removes or adds via search. Sends `materialIds` (ids) in the approval form.
 */
export function ExpenseItemsField({
  options,
  suggested,
}: {
  options: ReadonlyArray<MaterialOption>;
  suggested: ReadonlyArray<string>;
}) {
  const byId = useMemo(() => new Map(options.map((option) => [option.id, option])), [options]);
  const [selected, setSelected] = useState<string[]>(() => suggested.filter((id) => byId.has(id)));
  const aiSuggestion = new Set(suggested);

  if (options.length === 0) return null;

  return (
    <div>
      <p className="text-xs text-lapis">Itens da lista de materiais</p>
      {selected.length === 0 ? (
        <p className="mt-1 text-sm text-lapis">Nenhum item ligado. Ligue os itens que esta compra cobre.</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {selected.map((id) => {
            const option = byId.get(id);
            if (!option) return null;
            return (
              <li
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-prumo-claro py-1 pr-1 pl-2 text-sm text-prumo"
              >
                <input type="hidden" name="materialIds" value={id} />
                {aiSuggestion.has(id) ? <Sparkles className="size-3.5 shrink-0" aria-label="Sugerido pela IA" role="img" /> : null}
                <span className="truncate">{option.description}</span>
                <button
                  type="button"
                  onClick={() => setSelected((current) => current.filter((item) => item !== id))}
                  className="rounded p-0.5 hover:bg-prumo/15"
                  aria-label={`Desligar ${option.description}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ItemPicker
        options={options.filter((option) => !selected.includes(option.id))}
        onSelect={(id) => setSelected((current) => [...current, id])}
      />
    </div>
  );
}

/** Searchable dropdown to pick a list item. Arrows navigate, Enter picks, Esc closes. */
function ItemPicker({ options, onSelect }: { options: ReadonlyArray<MaterialOption>; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const results = useMemo(() => {
    const terms = normalizeText(query).split(" ").filter((term) => term !== "");
    const filtered = options.filter((option) => {
      const target = normalizeText(`${option.description} ${option.section ?? ""}`);
      return terms.every((term) => target.includes(term));
    });
    // Not yet purchased first: they are the natural candidates for a new purchase.
    return filtered.sort((a, b) => Number(a.purchased) - Number(b.purchased)).slice(0, MAX_RESULTS);
  }, [query, options]);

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

  function close() {
    setOpen(false);
    setQuery("");
    setActive(0);
    triggerRef.current?.focus();
  }

  function pick(id: string) {
    onSelect(id);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      // Don't submit the approval form when picking an item.
      event.preventDefault();
      const option = results[active];
      if (option) pick(option.id);
    }
  }

  if (options.length === 0) return null;
  const activeId = results[active] ? `${listId}-${results[active].id}` : undefined;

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
              aria-activedescendant={activeId}
              aria-label="Buscar item da lista"
              placeholder="Buscar item"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="h-11 w-full border-0 bg-transparent px-0 text-[15px] outline-none focus:ring-0 focus-visible:outline-none"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Itens da lista" className="max-h-64 overflow-y-auto p-1.5">
            {results.length === 0 ? (
              <li className="px-3 py-2.5 text-sm text-lapis">Nenhum item encontrado.</li>
            ) : (
              results.map((option, index) => (
                <li
                  key={option.id}
                  id={`${listId}-${option.id}`}
                  role="option"
                  aria-selected={index === active}
                  onPointerMove={() => setActive(index)}
                  onClick={() => pick(option.id)}
                  className="cursor-pointer rounded-md px-3 py-2 aria-selected:bg-concreto"
                >
                  <span className="block truncate text-[15px]">{option.description}</span>
                  <span className="block truncate text-xs text-lapis">
                    {[option.section, option.detail, option.purchased ? "já comprado" : null]
                      .filter((part) => part !== null)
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
