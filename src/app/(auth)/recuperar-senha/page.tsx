import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { forgotPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Recuperar senha"
      description="Enviamos um link para você criar uma nova senha."
      footer={
        <p>
          <Link href="/login" className="underline underline-offset-4 hover:text-grafite">
            Voltar para o login
          </Link>
        </p>
      }
    >
      <AuthForm
        action={forgotPasswordAction}
        submitLabel="Enviar link"
        fields={[{ name: "email", label: "Email da conta", type: "email", autoComplete: "email" }]}
      />
    </AuthShell>
  );
}
