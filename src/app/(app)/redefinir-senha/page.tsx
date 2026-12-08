import type { Metadata } from "next";
import { resetPasswordAction } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Nova senha" };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Nova senha" description="Escolha a nova senha da sua conta.">
      <AuthForm
        action={resetPasswordAction}
        submitLabel="Salvar senha"
        fields={[
          { name: "password", label: "Nova senha (mín. 8 caracteres)", type: "password", autoComplete: "new-password", minLength: 8 },
          { name: "confirmation", label: "Repita a nova senha", type: "password", autoComplete: "new-password", minLength: 8 },
        ]}
      />
    </AuthShell>
  );
}
