import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleSignIn } from "@/components/auth/google-sign-in";
import { safeNextPath } from "@/lib/redirect";
import { signUpAction } from "../actions";

export const metadata: Metadata = { title: "Criar conta" };

export default function SignUpPage({ searchParams }: PageProps<"/cadastro">) {
  return (
    <AuthShell
      title="Criar conta"
      description="Cadastre suas obras e acompanhe pendências, prazos e custos de cada uma."
      footer={
        <>
          <p>
            Ao criar a conta, você concorda com os{" "}
            <Link href="/termos" className="font-semibold text-grafite underline underline-offset-4">
              Termos de uso
            </Link>{" "}
            e com a{" "}
            <Link href="/privacidade" className="font-semibold text-grafite underline underline-offset-4">
              Política de privacidade
            </Link>
            .
          </p>
          <p>
            Já tem conta?{" "}
            <Link href="/login" className="font-semibold text-grafite underline underline-offset-4">
              Entrar
            </Link>
          </p>
        </>
      }
    >
      <Suspense>
        <SignUpFormContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function SignUpFormContent({ searchParams }: Pick<PageProps<"/cadastro">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(params.next, "/obras");
  return (
    <>
      <GoogleSignIn next={next} label="Criar conta com Google" />
      <AuthForm
        action={signUpAction}
        next={next}
        submitLabel="Criar conta"
        fields={[
          { name: "name", label: "Seu nome", type: "text", autoComplete: "name" },
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          { name: "password", label: "Senha (mín. 8 caracteres)", type: "password", autoComplete: "new-password", minLength: 8 },
        ]}
      />
    </>
  );
}
