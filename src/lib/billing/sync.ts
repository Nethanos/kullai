import "server-only";
import type Stripe from "stripe";
import { getServiceDb } from "@/lib/db/client";
import { planFromLookupKey } from "./plans";
import { getStripe } from "./stripe";

/** Statuses that still describe the customer's current subscription (in order of preference). */
const CURRENT_STATUSES: ReadonlyArray<Stripe.Subscription.Status> = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
];

const toIso = (seconds: number | null | undefined): string | null =>
  typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;

/** The subscription that represents the customer now: the newest current one, else the newest. */
export function pickSubscription(subscriptions: ReadonlyArray<Stripe.Subscription>): Stripe.Subscription | null {
  const newestFirst = [...subscriptions].sort((a, b) => b.created - a.created);
  for (const status of CURRENT_STATUSES) {
    const match = newestFirst.find((subscription) => subscription.status === status);
    if (match) return match;
  }
  return newestFirst[0] ?? null;
}

/**
 * Copies the customer's subscription from Stripe into `billing_accounts`. Always reads the
 * current state from Stripe instead of trusting the event payload, so events that arrive
 * late, twice or out of order all converge to the same row.
 */
export async function syncStripeCustomer(customerId: string): Promise<void> {
  const stripe = getStripe();
  const { data } = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  const subscription = pickSubscription(data);
  const item = subscription?.items.data[0];

  const fields = {
    stripe_subscription_id: subscription?.id ?? null,
    plan: planFromLookupKey(item?.price.lookup_key),
    subscription_status: subscription?.status ?? null,
    current_period_start: toIso(item?.current_period_start),
    current_period_end: toIso(item?.current_period_end),
    cancel_at: toIso(subscription?.cancel_at ?? (subscription?.cancel_at_period_end ? item?.current_period_end : null)),
    updated_at: new Date().toISOString(),
  };

  const db = getServiceDb();
  const byCustomer = await db.from("billing_accounts").update(fields).eq("stripe_customer_id", customerId).select("user_id");
  if (byCustomer.error) throw byCustomer.error;
  if (byCustomer.data.length > 0) return;

  // The customer id was not saved yet (the request that created it failed after Stripe answered):
  // fall back to the user id recorded on the Stripe customer.
  const customer = await stripe.customers.retrieve(customerId);
  const userId = customer.deleted ? null : customer.metadata.user_id;
  if (!userId) {
    console.warn(`[billing] Stripe customer ${customerId} has no kullAi user; ignored`);
    return;
  }
  const byUser = await db
    .from("billing_accounts")
    .update({ ...fields, stripe_customer_id: customerId })
    .eq("user_id", userId)
    .is("stripe_customer_id", null)
    .select("user_id");
  if (byUser.error) throw byUser.error;
  if (byUser.data.length === 0) console.warn(`[billing] no billing account to link to Stripe customer ${customerId}`);
}
