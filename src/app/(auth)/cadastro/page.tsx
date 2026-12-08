import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { safeNextPath } from "@/lib/redirect";
import { cadastroAction } from "../actions";

export const metadata: Metadata = { title: "Criar conta" };

export default function CadastroPage({ searchParams }: PageProps<"/cadastro">) {
  return (
    <AuthShell
      title="Criar conta"
      description="Cadastre suas obras e acompanhe pendências, prazos e custos de cada uma."
      footer={
        <p>
          Já tem conta?{" "}
          <Link href="/login" className="font-semibold text-grafite underline underline-offset-4">
            Entrar
          </Link>
        </p>
      }
    >
      <Suspense>
        <CadastroForm searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function CadastroForm({ searchParams }: Pick<PageProps<"/cadastro">, "searchParams">) {
  const params = await searchParams;
  return (
    <AuthForm
      action={cadastroAction}
      next={safeNextPath(params.next, "/obras")}
      submitLabel="Criar conta"
      fields={[
        { name: "nome", label: "Seu nome", type: "text", autoComplete: "name" },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Senha (mín. 8 caracteres)", type: "password", autoComplete: "new-password", minLength: 8 },
      ]}
    />
  );
}
