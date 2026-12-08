"use client";

import Link from "next/link";
import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { acceptInviteAction, type ProjectActionState } from "@/app/(app)/obras/actions";

const INITIAL: ProjectActionState = { error: null };

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, INITIAL);

  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.error ? (
        <p role="alert" className="rounded-lg bg-interdicao-claro px-4 py-3 text-sm text-interdicao">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-grafite font-semibold text-papel hover:bg-prumo disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        Aceitar convite
      </button>
      <Link href="/obras" className="block text-center text-sm text-lapis underline underline-offset-4 hover:text-grafite">
        Ir para minhas obras
      </Link>
    </form>
  );
}
