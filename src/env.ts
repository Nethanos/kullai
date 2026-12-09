import { z } from "zod";

/**
 * Environment variables validated with Zod.
 *
 * Getters are lazy (validated on first use, at runtime) so that
 * `next build` works without secrets and each flow requires only what it
 * uses: the UI doesn't need Gemini and the local harness doesn't need the
 * Evolution API variables, for example.
 *
 * No variable here is `NEXT_PUBLIC_`: all of them are read only on the server.
 */

const nonEmpty = z.string().trim().min(1);

const supabaseSchema = z.object({
  SUPABASE_URL: z.url(),
  /** Public key (anon/publishable). Used with the user's session; access is limited by RLS. */
  SUPABASE_ANON_KEY: nonEmpty,
});

const supabaseServiceSchema = z.object({
  SUPABASE_URL: z.url(),
  /** Bypasses RLS. Exclusive to ingestion (webhook/harness) and local scripts. */
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty,
});

const appSchema = z.object({
  /** Public app URL, used in email confirmation, password recovery and invite links. */
  SITE_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  /** kullAi WhatsApp number shown in the linking instructions (optional). */
  KULLAI_WHATSAPP_NUMBER: z.string().trim().optional(),
});

const googleSchema = z.object({
  /**
   * Google OAuth client (the same one configured in Supabase → Auth → Google). When set, the
   * app talks to Google itself and signs in with the ID token, so the consent screen shows the
   * app domain instead of `<ref>.supabase.co`. Missing → Supabase-hosted OAuth flow.
   */
  GOOGLE_CLIENT_ID: nonEmpty,
  GOOGLE_CLIENT_SECRET: nonEmpty,
});

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const aiSchema = z
  .object({
    /**
     * Model for classification and extraction, as `provider:model[@effort]` (see
     * `src/lib/ai/registry.ts`). Missing → `gemini:<GEMINI_MODEL>`.
     */
    AI_MODEL: optionalText,
    /** Speech-to-text for models that don't read audio, e.g. `groq:whisper-large-v3-turbo`. */
    AI_TRANSCRIBER: optionalText,
    /** Legacy: Gemini model when `AI_MODEL` is missing. */
    GEMINI_MODEL: optionalText,
    /** Keys: only the chosen providers' are needed. */
    GEMINI_API_KEY: optionalText,
    OPENAI_API_KEY: optionalText,
    ANTHROPIC_API_KEY: optionalText,
    DEEPINFRA_API_KEY: optionalText,
    GROQ_API_KEY: optionalText,
    MISTRAL_API_KEY: optionalText,
  })
  .transform((env) => ({
    model: env.AI_MODEL ?? `gemini:${env.GEMINI_MODEL ?? "gemini-3.5-flash"}`,
    transcriber: env.AI_TRANSCRIBER ?? null,
    keys: {
      gemini: env.GEMINI_API_KEY,
      openai: env.OPENAI_API_KEY,
      anthropic: env.ANTHROPIC_API_KEY,
      deepinfra: env.DEEPINFRA_API_KEY,
      groq: env.GROQ_API_KEY,
      mistral: env.MISTRAL_API_KEY,
    },
  }));

const evolutionSchema = z.object({
  EVOLUTION_API_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  EVOLUTION_API_KEY: nonEmpty,
  EVOLUTION_INSTANCE: nonEmpty,
  WEBHOOK_SECRET: z.string().min(16, "WEBHOOK_SECRET must be at least 16 characters"),
  /**
   * "true" processes messages from the connected number itself. Only for a personal number
   * connected to Evolution (local tests, or production before a dedicated kullAi number):
   * there the owner's messages arrive as `fromMe`. Leave empty with a dedicated number.
   */
  WHATSAPP_ACCEPT_OWN: z
    .string()
    .optional()
    .transform((value) => value === "true"),
});

const stripeSchema = z.object({
  /** Secret key (sk_test_… in development, sk_live_… in production) or a restricted key (rk_…). */
  STRIPE_SECRET_KEY: z.string().trim().regex(/^(sk|rk)_(test|live)_/, "STRIPE_SECRET_KEY must start with sk_ or rk_"),
  /** Signing secret of the webhook endpoint (whsec_…), from the Dashboard or `stripe listen`. */
  STRIPE_WEBHOOK_SECRET: z.string().trim().startsWith("whsec_", "STRIPE_WEBHOOK_SECRET must start with whsec_"),
  /** Customer portal configuration created by `npm run stripe:setup`. Empty → the account default. */
  STRIPE_PORTAL_CONFIGURATION_ID: z
    .string()
    .trim()
    .optional()
    .transform((id) => id || undefined),
});

export type SupabaseEnv = z.infer<typeof supabaseSchema>;
export type SupabaseServiceEnv = z.infer<typeof supabaseServiceSchema>;
export type AppEnv = z.infer<typeof appSchema>;
export type GoogleEnv = z.infer<typeof googleSchema>;
export type AiEnv = z.infer<typeof aiSchema>;
export type EvolutionEnv = z.infer<typeof evolutionSchema>;
export type StripeEnv = z.infer<typeof stripeSchema>;

function parseEnv<T extends z.ZodType>(schema: T, scope: string): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Invalid environment variables (${scope}):\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

function memo<T>(load: () => T): () => T {
  let cached: { value: T } | null = null;
  return () => {
    if (cached === null) cached = { value: load() };
    return cached.value;
  };
}

/** Supabase with the user's session (UI and proxy). */
export const getSupabaseEnv = memo(() => parseEnv(supabaseSchema, "supabase"));

/** Supabase service role (ingestion). */
export const getSupabaseServiceEnv = memo(() => parseEnv(supabaseServiceSchema, "supabase-service"));

/** Public app URLs and texts. */
export const getAppEnv = memo(() => parseEnv(appSchema, "app"));

/** Google OAuth client, or null when not configured (falls back to the Supabase-hosted flow). */
export const getGoogleEnv = memo((): GoogleEnv | null => {
  const result = googleSchema.safeParse(process.env);
  return result.success ? result.data : null;
});

/** AI models and provider keys: extraction (webhook, harness, imports and scripts). */
export const getAiEnv = memo(() => parseEnv(aiSchema, "ai"));

/** Evolution API + webhook secret: needed only by the WhatsApp webhook. */
export const getEvolutionEnv = memo(() => parseEnv(evolutionSchema, "evolution"));

/** Stripe: subscriptions (Assinatura page and the Stripe webhook). */
export const getStripeEnv = memo(() => parseEnv(stripeSchema, "stripe"));
