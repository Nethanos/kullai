"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import type { AuthFormState } from "@/app/(auth)/actions";

export interface AuthField {
  name: string;
  label: string;
  type: "email" | "password" | "text";
  autoComplete: string;
  minLength?: number;
  /** Link beside the label, e.g. "Esqueci a senha" next to the password. */
  aside?: { href: string; label: string };
}

const INITIAL: AuthFormState = { error: null, info: null };

const inputClass =
  "mt-1.5 h-12 w-full rounded-md border border-linha bg-papel px-3 text-base focus:border-grafite focus:outline-none";

/** Password with a show/hide toggle: typing on a phone keyboard without seeing it is where sign-ins fail. */
function PasswordInput({ field, autoFocus, invalid }: { field: AuthField; autoFocus: boolean; invalid: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={field.name}
        name={field.name}
        type={visible ? "text" : "password"}
        autoComplete={field.autoComplete}
        minLength={field.minLength}
        required
        autoFocus={autoFocus}
        aria-invalid={invalid}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? "Esconder senha" : "Mostrar senha"}
        aria-pressed={visible}
        className="absolute right-0 bottom-0 grid size-12 place-items-center rounded-md text-lapis hover:text-grafite"
      >
        {visible ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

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
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={field.name} className="block text-sm font-medium">
              {field.label}
            </label>
            {field.aside ? (
              <Link href={field.aside.href} className="text-sm text-lapis underline-offset-4 hover:text-grafite hover:underline">
                {field.aside.label}
              </Link>
            ) : null}
          </div>
          {field.type === "password" ? (
            <PasswordInput field={field} autoFocus={index === 0} invalid={state.error !== null} />
          ) : (
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              minLength={field.minLength}
              required
              autoFocus={index === 0}
              aria-invalid={state.error !== null}
              className={inputClass}
            />
          )}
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
