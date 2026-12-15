import "server-only";
import Stripe from "stripe";
import { getStripeEnv } from "@/env";

let client: Stripe | null = null;

/** Stripe client (API version pinned by the SDK). Server only. */
export function getStripe(): Stripe {
  if (client === null) {
    client = new Stripe(getStripeEnv().STRIPE_SECRET_KEY, {
      appInfo: { name: "kullAi", url: "https://kullai.com.br" },
      maxNetworkRetries: 2,
    });
  }
  return client;
}
