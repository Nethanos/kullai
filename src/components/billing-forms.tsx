"use client";

import { useActionState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import {
  manageSubscriptionAction,
  subscribeAction,
  type BillingActionState,
} from "@/app/(app)/obras/assinatura/actions";
import type { PlanId } from "@/lib/billing/plans";

const INITIAL: BillingActionState = { error: null };

const PRIMARY =
  "flex h-12 w-full items-center justify-center gap-1.5 rounded-md bg-grafite px-5 font-semibold text-papel hover:bg-prumo disabled:opacity-50";
const SECONDARY =
  "flex h-12 w-full items-center justify-center gap-1.5 rounded-md border border-linha font-semibold text-lapis hover:border-grafite hover:text-grafite disabled:opacity-50";

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mt-2 text-sm text-interdicao">
      {error}
    </p>
  ) : null;
}

/** Opens Stripe Checkout for `plan`. */
export function SubscribeButton({ plan, label, primary }: { plan: PlanId; label: string; primary: boolean }) {
  const [state, action, pending] = useActionState(subscribeAction, INITIAL);
  return (
    <form action={action}>
      <input type="hidden" name="plan" value={plan} />
      <button type="submit" disabled={pending} className={primary ? PRIMARY : SECONDARY}>
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        {label}
        {pending ? null : <ArrowRight className="size-4" aria-hidden />}
      </button>
      <ErrorLine error={state.error} />
    </form>
  );
}

/** Opens the Stripe customer portal (plan, payment method, invoices, cancel). */
export function ManageSubscriptionButton({ label, primary = false }: { label: string; primary?: boolean }) {
  const [state, action, pending] = useActionState(manageSubscriptionAction, INITIAL);
  return (
    <form action={action}>
      <button type="submit" disabled={pending} className={primary ? PRIMARY : SECONDARY}>
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        {label}
      </button>
      <ErrorLine error={state.error} />
    </form>
  );
}
