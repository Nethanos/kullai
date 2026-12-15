import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripeEnv } from "@/env";
import { getStripe } from "@/lib/billing/stripe";
import { syncStripeCustomer } from "@/lib/billing/sync";

/**
 * Events that can change a customer's subscription. Each one only tells us which customer to
 * re-read; `syncStripeCustomer` fetches the current state from Stripe, so duplicates and
 * out-of-order deliveries are harmless.
 */
const HANDLED = new Set<Stripe.Event.Type>([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

/** The customer id on the event's object (Checkout Session, Subscription or Invoice). */
function customerOf(event: Stripe.Event): string | null {
  const object: unknown = event.data.object;
  if (typeof object !== "object" || object === null || !("customer" in object)) return null;
  const customer = object.customer;
  if (typeof customer === "string") return customer;
  if (typeof customer === "object" && customer !== null && "id" in customer && typeof customer.id === "string") return customer.id;
  return null;
}

/**
 * Stripe webhook. Verifies the signature, then mirrors the customer's subscription into
 * `billing_accounts`. Sync failures return 500 so Stripe retries the delivery.
 */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = await getStripe().webhooks.constructEventAsync(body, signature, getStripeEnv().STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  if (!HANDLED.has(event.type)) return NextResponse.json({ status: "ignored" });

  const customerId = customerOf(event);
  if (customerId === null) return NextResponse.json({ status: "ignored", reason: "no_customer" });

  try {
    await syncStripeCustomer(customerId);
  } catch (error) {
    console.error(`[billing] sync failed for ${event.type} (${event.id})`, error);
    return NextResponse.json({ error: "sync failed" }, { status: 500 });
  }
  return NextResponse.json({ status: "synced" });
}
