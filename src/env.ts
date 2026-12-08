import { z } from "zod";

/**
 * Variáveis de ambiente validadas com Zod.
 *
 * Os getters são lazy (validados no primeiro uso, em runtime) para que o
 * `next build` funcione sem segredos e para que cada fluxo exija apenas o que
 * usa: a interface não precisa do Gemini e o harness local não precisa das
 * variáveis da Evolution API, por exemplo.
 *
 * Nenhuma variável aqui é `NEXT_PUBLIC_`: todas são lidas apenas no servidor.
 */

const nonEmpty = z.string().trim().min(1);

const supabaseSchema = z.object({
  SUPABASE_URL: z.url(),
  /** Chave pública (anon/publishable). Usada com a sessão do usuário; o acesso é limitado por RLS. */
  SUPABASE_ANON_KEY: nonEmpty,
});

const supabaseServiceSchema = z.object({
  SUPABASE_URL: z.url(),
  /** Ignora RLS. Exclusiva da ingestão (webhook/harness) e de scripts locais. */
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty,
});

const appSchema = z.object({
  /** URL pública do app, usada em links de confirmação de email, recuperação de senha e convites. */
  SITE_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  /** Número do WhatsApp do kullAi exibido nas instruções de vínculo (opcional). */
  KULLAI_WHATSAPP_NUMBER: z.string().trim().optional(),
});

const geminiSchema = z.object({
  GEMINI_API_KEY: nonEmpty,
  /** Vazio ou ausente → modelo padrão. */
  GEMINI_MODEL: z
    .string()
    .trim()
    .optional()
    .transform((model) => model || "gemini-3.5-flash"),
});

const evolutionSchema = z.object({
  EVOLUTION_API_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  EVOLUTION_API_KEY: nonEmpty,
  EVOLUTION_INSTANCE: nonEmpty,
  WEBHOOK_SECRET: z.string().min(16, "WEBHOOK_SECRET deve ter ao menos 16 caracteres"),
  /** Só em desenvolvimento: processa mensagens do próprio número conectado (teste com número pessoal). */
  WHATSAPP_ACEITAR_PROPRIAS: z
    .string()
    .optional()
    .transform((value) => value === "true"),
});

export type SupabaseEnv = z.infer<typeof supabaseSchema>;
export type SupabaseServiceEnv = z.infer<typeof supabaseServiceSchema>;
export type AppEnv = z.infer<typeof appSchema>;
export type GeminiEnv = z.infer<typeof geminiSchema>;
export type EvolutionEnv = z.infer<typeof evolutionSchema>;

function parseEnv<T extends z.ZodType>(schema: T, scope: string): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Variáveis de ambiente inválidas (${scope}):\n${z.prettifyError(result.error)}`);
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

/** Supabase com a sessão do usuário (interface e proxy). */
export const getSupabaseEnv = memo(() => parseEnv(supabaseSchema, "supabase"));

/** Supabase service role (ingestão). */
export const getSupabaseServiceEnv = memo(() => parseEnv(supabaseServiceSchema, "supabase-service"));

/** URLs e textos públicos do app. */
export const getAppEnv = memo(() => parseEnv(appSchema, "app"));

/** Gemini: extração multimodal (webhook, harness e script de teste). */
export const getGeminiEnv = memo(() => parseEnv(geminiSchema, "gemini"));

/** Evolution API + segredo do webhook: necessários só no webhook do WhatsApp. */
export const getEvolutionEnv = memo(() => parseEnv(evolutionSchema, "evolution"));
