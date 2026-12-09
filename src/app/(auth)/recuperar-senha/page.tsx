import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { forgotPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Recuperar senha"
      description="Informe o email da conta. Enviamos um link para você criar uma nova senha."
      back={{ href: "/login", label: "Entrar" }}
    >
      <AuthForm
        action={forgotPasswordAction}
        submitLabel="Enviar link"
        fields={[{ name: "email", label: "Email da conta", type: "email", autoComplete: "email" }]}
      />
    </AuthShell>
  );
}
