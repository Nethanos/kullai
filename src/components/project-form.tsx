"use client";

import { useActionState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { ProjectActionState } from "@/app/(app)/obras/actions";
import { formatDecimalInput } from "@/lib/format";

const INITIAL: ProjectActionState = { error: null };

const inputClass =
  "mt-1.5 h-11 w-full rounded-md border border-linha bg-papel px-3 text-base focus:border-grafite focus:outline-none disabled:bg-concreto disabled:text-lapis";

/** Same box with room for the `R$` prefix. */
const moneyInputClass = inputClass.replace("mt-1.5 ", "").replace("px-3", "pr-3 pl-10");

export interface ProjectFormValues {
  name: string;
  address: string | null;
  planned_budget: number | null;
  start_date: string | null;
  expected_end_date: string | null;
}

/** Project create/edit form. `readOnly` for members who are not owners. */
export function ProjectForm({
  action,
  projectId,
  values,
  submitLabel,
  readOnly = false,
}: {
  action: (state: ProjectActionState, form: FormData) => Promise<ProjectActionState>;
  projectId?: string;
  values?: ProjectFormValues;
  submitLabel: string;
  readOnly?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  return (
    <form action={formAction} className="space-y-4">
      {projectId ? <input type="hidden" name="projectId" value={projectId} /> : null}
      <fieldset disabled={readOnly || pending} className="space-y-4">
        <div>
          <label htmlFor="project-name" className="block text-sm font-medium">
            Nome da obra
          </label>
          <input
            id="project-name"
            name="name"
            required
            maxLength={120}
            defaultValue={values?.name ?? ""}
            placeholder="Ex.: Apartamento Pinheiros"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="project-address" className="block text-sm font-medium">
            Endereço <span className="font-normal text-lapis">(opcional)</span>
          </label>
          <input
            id="project-address"
            name="address"
            maxLength={240}
            autoComplete="street-address"
            defaultValue={values?.address ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="project-budget" className="block text-sm font-medium">
            Orçamento previsto <span className="font-normal text-lapis">(opcional)</span>
          </label>
          <div className="relative mt-1.5">
            <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-lapis">
              R$
            </span>
            <input
              id="project-budget"
              name="planned_budget"
              inputMode="decimal"
              defaultValue={values?.planned_budget != null ? formatDecimalInput(values.planned_budget) : ""}
              placeholder="150.000,00"
              aria-describedby="project-budget-hint"
              className={`${moneyInputClass} wide font-bold tabular-nums`}
            />
          </div>
          <p id="project-budget-hint" className="mt-1.5 text-xs text-lapis">
            Com o orçamento, o kullAi mostra o saldo e avisa quando os gastos passam do previsto.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="project-start" className="block text-sm font-medium">
              Início
            </label>
            <input
              id="project-start"
              name="start_date"
              type="date"
              defaultValue={values?.start_date ?? ""}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="project-end" className="block text-sm font-medium">
              Entrega prevista
            </label>
            <input
              id="project-end"
              name="expected_end_date"
              type="date"
              defaultValue={values?.expected_end_date ?? ""}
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
          className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-grafite font-semibold text-papel hover:bg-prumo disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          {submitLabel}
        </button>
      )}
    </form>
  );
}
