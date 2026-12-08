"use client";

import { useActionState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { ObraActionState } from "@/app/(app)/obras/actions";
import type { TipoEventoAcionavel } from "@/lib/extraction/constants";

const INITIAL: ObraActionState = { error: null };

const OPCOES: ReadonlyArray<{ tipo: TipoEventoAcionavel; titulo: string; efeito: string }> = [
  { tipo: "pendencia", titulo: "Pendências", efeito: "Entram direto em Gargalos." },
  { tipo: "gasto", titulo: "Gastos", efeito: "Entram no Financeiro e marcam como comprados os itens da lista que a IA ligou." },
  { tipo: "diario", titulo: "Diário", efeito: "Entram direto no Diário." },
  {
    tipo: "lista_materiais",
    titulo: "Listas de materiais",
    efeito: "Aplicam na lista da obra todas as mudanças da planilha. Itens comprados nunca saem.",
  },
];

/** Tipos aprovados sem passar pela Triagem. `readOnly` para quem não é dono. */
export function AprovacaoAutomaticaForm({
  action,
  obraId,
  ativos,
  readOnly,
}: {
  action: (state: ObraActionState, form: FormData) => Promise<ObraActionState>;
  obraId: string;
  ativos: readonly TipoEventoAcionavel[];
  readOnly: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  return (
    <form action={formAction}>
      <input type="hidden" name="obraId" value={obraId} />
      <p className="text-sm text-lapis">
        O que estiver marcado não passa pela Triagem: a IA registra e já conta como aprovado. Desmarcado, continua
        esperando sua revisão.
      </p>
      <fieldset disabled={readOnly || pending} className="mt-3 divide-y divide-linha">
        <legend className="sr-only">Aprovar automaticamente</legend>
        {OPCOES.map(({ tipo, titulo, efeito }) => (
          <label key={tipo} className="flex cursor-pointer items-start gap-3 py-3 has-disabled:cursor-default">
            <input
              type="checkbox"
              name="tipos"
              value={tipo}
              defaultChecked={ativos.includes(tipo)}
              className="mt-0.5 size-5 shrink-0 accent-prumo"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{titulo}</span>
              <span className="block text-sm text-lapis">{efeito}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {state.error ? (
        <p role="alert" className="mt-2 text-sm text-interdicao">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="mt-2 flex items-center gap-1.5 text-sm text-prumo">
          <Check className="size-4" aria-hidden />
          Aprovação automática salva. Vale para as próximas mensagens.
        </p>
      ) : null}

      {readOnly ? (
        <p className="mt-2 text-sm text-lapis">Só o dono da obra pode mudar isso.</p>
      ) : (
        <button
          type="submit"
          disabled={pending}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-grafite font-semibold text-papel hover:bg-prumo disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          Salvar aprovação automática
        </button>
      )}
    </form>
  );
}
