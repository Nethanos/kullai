"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import type { AuthFormState } from "@/app/(auth)/actions";

export interface AuthField {
  name: string;
  label: string;
  type: "email" | "password" | "text";
  autoComplete: string;
  minLength?: number;
}

const INITIAL: AuthFormState = { error: null, info: null };

export function AuthForm({
  action,
  fields,
  submitLabel,
  next,
}: {
  action: (state: AuthFormState, form: FormData) => Promise<AuthFormState>;
  fields: readonly AuthField[];
  submitLabel: string;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  if (state.info) {
    return (
      <p role="status" className="mt-8 rounded-lg border border-prumo/30 bg-prumo-claro px-4 py-3 text-sm text-prumo">
        {state.info}
      </p>
    );
  }

  return (
    <form action={formAction} className="mt-8 space-y-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {fields.map((field, index) => (
        <div key={field.name}>
          <label htmlFor={field.name} className="block text-sm font-medium">
            {field.label}
          </label>
          <input
            id={field.name}
            name={field.name}
            type={field.type}
            autoComplete={field.autoComplete}
            minLength={field.minLength}
            required
            autoFocus={index === 0}
            aria-invalid={state.error !== null}
            className="mt-1.5 h-12 w-full rounded-md border border-linha bg-papel px-3 text-base focus:border-grafite focus:outline-none"
          />
        </div>
      ))}
      {state.error ? (
        <p role="alert" className="text-sm text-interdicao">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-grafite font-semibold text-papel hover:bg-prumo disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        {submitLabel}
      </button>
    </form>
  );
}
