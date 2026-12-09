import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleSignIn } from "@/components/auth/google-sign-in";
import { safeNextPath } from "@/lib/redirect";
import { loginAction } from "../actions";

export const metadata: Metadata = { title: "Entrar" };

const ERRORS: Record<string, string> = {
  link: "O link expirou ou já foi usado. Entre com sua senha ou peça um novo link.",
  google: "Não foi possível entrar com o Google. Tente de novo ou use email e senha.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell
      title="kullAi"
      description="Acompanhe suas obras a partir dos grupos de WhatsApp."
      footer={
        <>
          <p>
            Ainda não tem conta?{" "}
            <Link href="/cadastro" className="font-semibold text-grafite underline underline-offset-4">
              Criar conta
            </Link>
          </p>
          <p>
            <Link href="/recuperar-senha" className="underline underline-offset-4 hover:text-grafite">
              Esqueci minha senha
            </Link>
          </p>
        </>
      }
    >
      <Suspense>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(params.next, "/");
  const error = typeof params.erro === "string" ? ERRORS[params.erro] : undefined;

  return (
    <>
      {error ? (
        <p role="alert" className="mt-6 rounded-lg bg-interdicao-claro px-4 py-3 text-sm text-interdicao">
          {error}
        </p>
      ) : null}
      <GoogleSignIn next={next} />
      <AuthForm
        action={loginAction}
        next={next}
        submitLabel="Entrar"
        fields={[
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          { name: "password", label: "Senha", type: "password", autoComplete: "current-password" },
        ]}
      />
    </>
  );
}
