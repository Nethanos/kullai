"use client";

import { useActionState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { ProjectActionState } from "@/app/(app)/obras/actions";
import type { ActionableEventType } from "@/lib/extraction/constants";

const INITIAL: ProjectActionState = { error: null };

const OPTIONS: ReadonlyArray<{ type: ActionableEventType; title: string; effect: string }> = [
  { type: "task", title: "Pendências", effect: "Entram direto em Gargalos." },
  { type: "expense", title: "Gastos", effect: "Entram no Financeiro e marcam como comprados os itens da lista que a IA ligou." },
  { type: "daily_log", title: "Diário", effect: "Entram direto no Diário." },
  {
    type: "materials_list",
    title: "Listas de materiais",
    effect: "Aplicam na lista da obra todas as mudanças da planilha. Itens comprados nunca saem.",
  },
];

/** Types approved without going through Triage. `readOnly` for non-owners. */
export function AutoApprovalForm({
  action,
  projectId,
  enabledTypes,
  readOnly,
}: {
  action: (state: ProjectActionState, form: FormData) => Promise<ProjectActionState>;
  projectId: string;
  enabledTypes: readonly ActionableEventType[];
  readOnly: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  return (
    <form action={formAction}>
      <input type="hidden" name="projectId" value={projectId} />
      <p className="text-sm text-lapis">
        O que estiver marcado não passa pela Triagem: a IA registra e já conta como aprovado. Desmarcado, continua
        esperando sua revisão.
      </p>
      <fieldset disabled={readOnly || pending} className="mt-3 divide-y divide-linha">
        <legend className="sr-only">Aprovar automaticamente</legend>
        {OPTIONS.map(({ type, title, effect }) => (
          <label key={type} className="flex cursor-pointer items-start gap-3 py-3 has-disabled:cursor-default">
            <input
              type="checkbox"
              name="types"
              value={type}
              defaultChecked={enabledTypes.includes(type)}
              className="mt-0.5 size-5 shrink-0 accent-prumo"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-sm text-lapis">{effect}</span>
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
