"use client";

import { useActionState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { ObraActionState } from "@/app/(app)/obras/actions";
import { formatDecimalInput } from "@/lib/format";

const INITIAL: ObraActionState = { error: null };

const inputClass =
  "mt-1.5 h-11 w-full rounded-md border border-linha bg-papel px-3 text-base focus:border-grafite focus:outline-none disabled:bg-concreto disabled:text-lapis";

export interface ObraFormValues {
  nome: string;
  endereco: string | null;
  orcamento_previsto: number | null;
  data_inicio: string | null;
  data_entrega_prevista: string | null;
}

/** Formulário de criação/edição de obra. `readOnly` para membros que não são donos. */
export function ObraForm({
  action,
  obraId,
  values,
  submitLabel,
  readOnly = false,
}: {
  action: (state: ObraActionState, form: FormData) => Promise<ObraActionState>;
  obraId?: string;
  values?: ObraFormValues;
  submitLabel: string;
  readOnly?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  return (
    <form action={formAction} className="space-y-4">
      {obraId ? <input type="hidden" name="obraId" value={obraId} /> : null}
      <fieldset disabled={readOnly || pending} className="space-y-4">
        <div>
          <label htmlFor="obra-nome" className="block text-sm font-medium">
            Nome da obra
          </label>
          <input
            id="obra-nome"
            name="nome"
            required
            maxLength={120}
            defaultValue={values?.nome ?? ""}
            placeholder="Ex.: Apartamento Pinheiros"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="obra-endereco" className="block text-sm font-medium">
            Endereço <span className="font-normal text-lapis">(opcional)</span>
          </label>
          <input
            id="obra-endereco"
            name="endereco"
            maxLength={240}
            autoComplete="street-address"
            defaultValue={values?.endereco ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="obra-orcamento" className="block text-sm font-medium">
            Orçamento previsto em R$ <span className="font-normal text-lapis">(opcional)</span>
          </label>
          <input
            id="obra-orcamento"
            name="orcamento_previsto"
            inputMode="decimal"
            defaultValue={values?.orcamento_previsto != null ? formatDecimalInput(values.orcamento_previsto) : ""}
            placeholder="150000,00"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="obra-inicio" className="block text-sm font-medium">
              Início
            </label>
            <input
              id="obra-inicio"
              name="data_inicio"
              type="date"
              defaultValue={values?.data_inicio ?? ""}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="obra-entrega" className="block text-sm font-medium">
              Entrega prevista
            </label>
            <input
              id="obra-entrega"
              name="data_entrega_prevista"
              type="date"
              defaultValue={values?.data_entrega_prevista ?? ""}
              className={inputClass}
            />
          </div>
        </div>
      </fieldset>

      {state.error ? (
        <p role="alert" className="text-sm text-interdicao">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-prumo">
          <Check className="size-4" aria-hidden />
          Dados salvos.
        </p>
      ) : null}

      {readOnly ? (
        <p className="text-sm text-lapis">Só o dono da obra pode editar estes dados.</p>
      ) : (
        <button
          type="submit"
          disabled={pending}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-grafite font-semibold text-papel hover:bg-prumo disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          {submitLabel}
        </button>
      )}
    </form>
  );
}
