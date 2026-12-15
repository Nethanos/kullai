"use server";

import { redirect } from "next/navigation";
import { getAppEnv, getStripeEnv } from "@/env";
import { PIX_MANDATE_MAX_AMOUNT, PLANS, isPlanId } from "@/lib/billing/plans";
import { getStripe } from "@/lib/billing/stripe";
import { getServiceDb } from "@/lib/db/client";
import { requireUser, type SessionUser } from "@/lib/supabase/server";
import type { Db } from "@/lib/db/client";

export type BillingActionState = { error: string | null };

/** Subscription statuses that already belong to the customer: change them in the portal, not a new checkout. */
const MANAGED_IN_PORTAL = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);

/** Stripe asks for a trial end at least 48 hours away. */
const MIN_TRIAL_LEFT_MS = 48 * 60 * 60 * 1000;

async function loadAccount(db: Db, userId: string) {
  const { data, error } = await db
    .from("billing_accounts")
    .select("stripe_customer_id, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  return data;
}

/**
 * The user's Stripe customer, created on first use. The idempotency key keeps a double click
 * from creating two customers; the row is written with the service role (users cannot write
 * billing columns).
 */
async function ensureCustomer(user: SessionUser, existing: string | null): Promise<string> {
  if (existing) return existing;
  const customer = await getStripe().customers.create(
    { email: user.email || undefined, metadata: { user_id: user.id } },
    { idempotencyKey: `kullai-customer-${user.id}` },
  );
  const { error } = await getServiceDb()
    .from("billing_accounts")
    .update({ stripe_customer_id: customer.id, updated_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("stripe_customer_id", null);
  if (error) throw error;
  return customer.id;
}

/** Opens Stripe Checkout for the chosen plan (card or Pix Automático). */
export async function subscribeAction(_prev: BillingActionState, form: FormData): Promise<BillingActionState> {
  const { db, user } = await requireUser();
  const planId = form.get("plan");
  if (!isPlanId(planId)) return { error: "Plano inválido." };
  const plan = PLANS[planId];

  let url: string;
  try {
    const account = await loadAccount(db, user.id);
    if (account.subscription_status && MANAGED_IN_PORTAL.has(account.subscription_status)) {
      return { error: "Você já tem uma assinatura. Use Gerenciar assinatura para trocar de plano." };
    }

    const stripe = getStripe();
    const customer = await ensureCustomer(user, account.stripe_customer_id);
    const { data: prices } = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 });
    const price = prices[0];
    if (!price) {
      console.error(`[billing] no active Stripe price with lookup key ${plan.lookupKey}`);
      return { error: "Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos." };
    }

    // Days left in the app trial carry over, so subscribing early never costs trial days.
    // Only for a first subscription: whoever already subscribed once has used the trial.
    const trialEnd = new Date(account.trial_ends_at).getTime();
    const keepTrial = account.subscription_status === null && trialEnd - Date.now() >= MIN_TRIAL_LEFT_MS;

    const site = getAppEnv().SITE_URL;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      locale: "pt-BR",
      line_items: [{ price: price.id, quantity: 1 }],
      subscription_data: {
        metadata: { user_id: user.id, plan: plan.id },
        ...(keepTrial ? { trial_end: Math.floor(trialEnd / 1000) } : {}),
      },
      // Pix Automático mandate. In subscription mode Stripe takes only `amount` and `payment_schedule`
      // (it rejects `amount_type`; the default is already "maximum", up to this amount per cycle).
      payment_method_options: {
        pix: {
          mandate_options: {
            amount: PIX_MANDATE_MAX_AMOUNT,
            payment_schedule: "monthly",
          },
        },
      },
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      allow_promotion_codes: true,
      success_url: `${site}/obras/assinatura?checkout=concluido&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/obras/assinatura`,
    });
    if (!session.url) throw new Error("Checkout Session without url");
    url = session.url;
  } catch (error) {
    console.error("[billing] checkout failed", error);
    return { error: "Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos." };
  }
  redirect(url);
}

/** Opens the Stripe customer portal: change plan, payment method, invoices, cancel. */
export async function manageSubscriptionAction(): Promise<BillingActionState> {
  const { db, user } = await requireUser();

  let url: string;
  try {
    const account = await loadAccount(db, user.id);
    if (!account.stripe_customer_id) return { error: "Você ainda não tem assinatura. Escolha um plano abaixo." };
    const session = await getStripe().billingPortal.sessions.create({
      customer: account.stripe_customer_id,
      return_url: `${getAppEnv().SITE_URL}/obras/assinatura`,
      locale: "pt-BR",
      configuration: getStripeEnv().STRIPE_PORTAL_CONFIGURATION_ID,
    });
    url = session.url;
  } catch (error) {
    console.error("[billing] portal failed", error);
    return { error: "Não foi possível abrir a gestão da assinatura agora. Tente de novo em alguns minutos." };
  }
  redirect(url);
}
