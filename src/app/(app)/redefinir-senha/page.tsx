import type { Metadata } from "next";
import { redefinirSenhaAction } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Nova senha" };

export default function RedefinirSenhaPage() {
  return (
    <AuthShell title="Nova senha" description="Escolha a nova senha da sua conta.">
      <AuthForm
        action={redefinirSenhaAction}
        submitLabel="Salvar senha"
        fields={[
          { name: "password", label: "Nova senha (mín. 8 caracteres)", type: "password", autoComplete: "new-password", minLength: 8 },
          { name: "confirmacao", label: "Repita a nova senha", type: "password", autoComplete: "new-password", minLength: 8 },
        ]}
      />
    </AuthShell>
  );
}
