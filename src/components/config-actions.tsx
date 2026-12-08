"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Copy, LoaderCircle, Link2 } from "lucide-react";
import type { InviteActionState, ProjectActionState } from "@/app/(app)/obras/actions";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-linha bg-papel px-3 text-sm font-semibold hover:border-grafite"
    >
      {copied ? <Check className="size-4 text-prumo" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? "Copiado" : label}
    </button>
  );
}

/** Button for an action that needs confirmation. `action` must be a Server Action already bound to the ids. */
export function ConfirmActionButton({
  action,
  label,
  confirmText,
  variant = "neutral",
}: {
  action: () => Promise<ProjectActionState>;
  label: string;
  confirmText: string;
  variant?: "neutral" | "danger";
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const tone =
    variant === "danger"
      ? "border-interdicao/40 text-interdicao hover:border-interdicao"
      : "border-linha text-grafite hover:border-grafite";

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(confirmText)) return;
          setError(null);
          startTransition(async () => {
            const result = await action();
            if (result.error) setError(result.error);
          });
        }}
        className={`inline-flex h-10 items-center gap-1.5 rounded-md border bg-papel px-3 text-sm font-semibold disabled:opacity-60 ${tone}`}
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        {label}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-interdicao">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const INVITE_INITIAL: InviteActionState = { error: null, link: null };

export function InviteGenerator({
  projectId,
  action,
}: {
  projectId: string;
  action: (state: InviteActionState, form: FormData) => Promise<InviteActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, INVITE_INITIAL);

  return (
    <div>
      <form action={formAction}>
        <input type="hidden" name="projectId" value={projectId} />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center gap-1.5 rounded-md bg-grafite px-3 text-sm font-semibold text-papel hover:bg-prumo disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          Gerar link de convite
        </button>
      </form>
      {state.error ? (
        <p role="alert" className="mt-2 text-sm text-interdicao">
          {state.error}
        </p>
      ) : null}
      {state.link ? (
        <div className="mt-3 rounded-md border border-linha bg-concreto/60 p-3">
          <p className="text-sm">
            Envie este link para a pessoa. Ele vale por 7 dias, para uma única pessoa, e não será mostrado de novo.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              readOnly
              value={state.link}
              aria-label="Link de convite"
              onFocus={(event) => event.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-md border border-linha bg-papel px-2 text-sm"
            />
            <CopyButton value={state.link} label="Copiar" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
