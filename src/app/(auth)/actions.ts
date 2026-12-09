"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAppEnv, getGoogleEnv } from "@/env";
import { GOOGLE_CALLBACK_PATH, GOOGLE_OAUTH_COOKIE, googleAuthorizeUrl, newGoogleOAuthState } from "@/lib/auth/google";
import { safeNextPath } from "@/lib/redirect";
import { getUserDb } from "@/lib/supabase/server";

export type AuthFormState = { error: string | null; info: string | null };

const EmailSchema = z.email("Informe um email válido").transform((email) => email.toLowerCase());
const PasswordSchema = z.string().min(8, "A senha precisa ter ao menos 8 caracteres").max(72, "Senha muito longa");

function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** Supabase Auth messages translated into the UI voice. */
function authErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case "invalid_credentials":
      return "Email ou senha incorretos.";
    case "email_not_confirmed":
      return "Confirme seu email pelo link que enviamos antes de entrar.";
    case "user_already_exists":
    case "email_exists":
      return "Já existe uma conta com este email. Entre ou recupere a senha.";
    case "weak_password":
      return "Senha fraca. Use ao menos 8 caracteres misturando letras e números.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.";
    case "same_password":
      return "A nova senha precisa ser diferente da atual.";
    default:
      return fallback;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Post-login destination without `next`: last opened project (proxy cookie) or the project list. */
async function defaultDestination(): Promise<string> {
  const lastProject = (await cookies()).get("current_project")?.value;
  return lastProject && UUID.test(lastProject) ? `/obras/${lastProject}` : "/obras";
}

function confirmUrl(next: string): string {
  return `${getAppEnv().SITE_URL}/auth/confirm?next=${encodeURIComponent(next)}`;
}

export async function loginAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = EmailSchema.safeParse(field(form, "email"));
  const password = form.get("password");
  if (!email.success || typeof password !== "string" || password === "") {
    return { error: "Informe email e senha.", info: null };
  }

  const db = await getUserDb();
  const { error } = await db.auth.signInWithPassword({ email: email.data, password });
  if (error) return { error: authErrorMessage(error.code, "Não foi possível entrar. Tente de novo."), info: null };

  const next = safeNextPath(field(form, "next"), "/");
  // Server Actions redirect without going through the proxy, so "/" is resolved here.
  redirect(next === "/" ? await defaultDestination() : next);
}

export async function signUpAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Informe seu nome").max(120, "Nome muito longo"),
      email: EmailSchema,
      password: PasswordSchema,
    })
    .safeParse({ name: field(form, "name"), email: field(form, "email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revise os dados.", info: null };

  const next = safeNextPath(field(form, "next"), "/obras");
  const db = await getUserDb();
  const { data, error } = await db.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { name: parsed.data.name }, emailRedirectTo: confirmUrl(next) },
  });
  if (error) return { error: authErrorMessage(error.code, "Não foi possível criar a conta. Tente de novo."), info: null };

  // Email confirmation disabled in the Supabase project: a session already exists.
  if (data.session) redirect(next);

  return {
    error: null,
    info: `Enviamos um link de confirmação para ${parsed.data.email}. Abra o email neste aparelho para ativar a conta.`,
  };
}

/**
 * Starts the Google login. Works for both sign-in and sign-up: the first Google login
 * creates the account.
 * - With GOOGLE_CLIENT_ID/SECRET: the app runs the OAuth flow itself and Google returns to
 *   /auth/google on the app domain (the consent screen shows our domain).
 * - Without them: Supabase-hosted flow (PKCE), returning to /auth/confirm with `?code=`.
 */
export async function googleSignInAction(form: FormData): Promise<void> {
  const next = safeNextPath(field(form, "next"), "/");
  const google = getGoogleEnv();
  if (google) {
    const oauth = newGoogleOAuthState(next);
    (await cookies()).set(GOOGLE_OAUTH_COOKIE, JSON.stringify(oauth), {
      path: GOOGLE_CALLBACK_PATH,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 10 * 60,
    });
    redirect(googleAuthorizeUrl(google, getAppEnv().SITE_URL, oauth));
  }

  const db = await getUserDb();
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: confirmUrl(next) },
  });
  if (error || !data.url) redirect("/login?erro=google");
  redirect(data.url);
}

export async function forgotPasswordAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = EmailSchema.safeParse(field(form, "email"));
  if (!email.success) return { error: "Informe um email válido.", info: null };

  const db = await getUserDb();
  const { error } = await db.auth.resetPasswordForEmail(email.data, { redirectTo: confirmUrl("/redefinir-senha") });
  if (error && (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit")) {
    return { error: authErrorMessage(error.code, ""), info: null };
  }
  // Same response whether or not the account exists (does not reveal registered emails).
  return { error: null, info: `Se houver uma conta para ${email.data}, enviamos um link para criar uma nova senha.` };
}

export async function resetPasswordAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const password = PasswordSchema.safeParse(form.get("password"));
  if (!password.success) return { error: password.error.issues[0]?.message ?? "Senha inválida.", info: null };
  if (form.get("password") !== form.get("confirmation")) return { error: "As senhas não conferem.", info: null };

  const db = await getUserDb();
  const { error } = await db.auth.updateUser({ password: password.data });
  if (error) return { error: authErrorMessage(error.code, "Não foi possível salvar a senha. Peça um novo link."), info: null };

  redirect("/obras");
}

export async function logoutAction(): Promise<void> {
  const db = await getUserDb();
  await db.auth.signOut();
  redirect("/login");
}
