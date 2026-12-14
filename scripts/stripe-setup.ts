/**
 * Creates (or finds) everything kullAi needs in a Stripe account. Safe to run again.
 *
 *   npm run stripe:setup                                  # products, prices, customer portal
 *   npm run stripe:setup -- --webhook https://app.kullai.com.br/api/webhook/stripe
 *
 * Reads STRIPE_SECRET_KEY from .env.local. Run it once in the sandbox (sk_test_…) and once in
 * live mode (sk_live_…). It prints the values to put in the environment.
 */
import Stripe from "stripe";
import { PLANS, PLAN_IDS } from "../src/lib/billing/plans";

const WEBHOOK_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
];

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error("STRIPE_SECRET_KEY is missing (.env.local).");
  process.exit(1);
}
const stripe = new Stripe(key);
const mode = key.includes("_live_") ? "LIVE" : "sandbox";

async function ensurePrice(planId: (typeof PLAN_IDS)[number]): Promise<Stripe.Price> {
  const plan = PLANS[planId];
  const { data } = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, expand: ["data.product"], limit: 1 });
  const existing = data[0];
  if (existing) {
    if (existing.unit_amount !== plan.amount || existing.currency !== "brl") {
      throw new Error(
        `Price ${existing.id} (${plan.lookupKey}) is ${existing.unit_amount} ${existing.currency}; the app expects ${plan.amount} brl. ` +
          "Create a new price and move the lookup key to it (transfer_lookup_key) instead of editing this one.",
      );
    }
    console.log(`  price ${plan.lookupKey}: ${existing.id} (already existed)`);
    return existing;
  }
  const product = await stripe.products.create({
    name: `kullAi — ${plan.name}`,
    description: plan.description,
    metadata: { kullai_plan: plan.id },
  });
  const price = await stripe.prices.create({
    product: product.id,
    currency: "brl",
    unit_amount: plan.amount,
    recurring: { interval: "month" },
    lookup_key: plan.lookupKey,
    nickname: `${plan.name} mensal`,
    tax_behavior: "inclusive",
  });
  console.log(`  price ${plan.lookupKey}: ${price.id} (created)`);
  return price;
}

async function ensurePortal(prices: Stripe.Price[]): Promise<Stripe.BillingPortal.Configuration> {
  const settings = {
    name: "kullAi",
    business_profile: { headline: "Gerencie sua assinatura do kullAi" },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "name", "tax_id", "address"] },
      subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "unused", "missing_features", "switched_service", "other"] } },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        products: prices.map((price) => ({
          product: typeof price.product === "string" ? price.product : price.product.id,
          prices: [price.id],
        })),
        // Pix Automático allows one charge per cycle: no mid-cycle proration invoices.
        proration_behavior: "none",
        // Downgrades take effect at the end of the paid cycle.
        schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
      },
    },
  } satisfies Stripe.BillingPortal.ConfigurationUpdateParams;
  const { data } = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const existing = data.find((configuration) => configuration.metadata?.kullai === "portal");
  if (existing) {
    const updated = await stripe.billingPortal.configurations.update(existing.id, settings);
    console.log(`  portal: ${updated.id} (updated)`);
    return updated;
  }
  const created = await stripe.billingPortal.configurations.create({ ...settings, metadata: { kullai: "portal" } });
  console.log(`  portal: ${created.id} (created)`);
  return created;
}

async function ensureWebhook(url: string): Promise<void> {
  const { data } = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = data.find((endpoint) => endpoint.url === url);
  if (existing) {
    await stripe.webhookEndpoints.update(existing.id, { enabled_events: WEBHOOK_EVENTS });
    console.log(`  webhook: ${existing.id} (events updated; its signing secret is in the Dashboard)`);
    return;
  }
  const created = await stripe.webhookEndpoints.create({ url, enabled_events: WEBHOOK_EVENTS, description: "kullAi" });
  console.log(`  webhook: ${created.id} (created)`);
  console.log(`\nSTRIPE_WEBHOOK_SECRET=${created.secret}`);
}

async function main() {
  console.log(`Stripe ${mode}`);
  const prices = [];
  for (const planId of PLAN_IDS) prices.push(await ensurePrice(planId));
  const portal = await ensurePortal(prices);

  const webhookFlag = process.argv.indexOf("--webhook");
  if (webhookFlag !== -1) {
    const url = process.argv[webhookFlag + 1];
    if (!url?.startsWith("https://")) throw new Error("--webhook needs an https URL");
    await ensureWebhook(url);
  }

  console.log(`\nSTRIPE_PORTAL_CONFIGURATION_ID=${portal.id}`);
  console.log("\nIn the Dashboard, enable card and Pix in Settings → Payment methods, and turn on Pix Automático if your account shows the option.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
