import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { AcceptInviteForm } from "./accept-form";

export const metadata: Metadata = { title: "Convite" };

export default function InvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <AuthShell
      title="Convite para obra"
      description="Você foi convidado para acompanhar uma obra no kullAi. Ao aceitar, ela aparece na sua lista de obras."
    >
      <Suspense>
        <InviteContent params={params} />
      </Suspense>
    </AuthShell>
  );
}

async function InviteContent({ params }: Pick<PageProps<"/convite/[token]">, "params">) {
  const { token } = await params;
  return <AcceptInviteForm token={token} />;
}
