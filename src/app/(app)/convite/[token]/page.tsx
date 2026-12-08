import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { AceitarConviteForm } from "./aceitar-form";

export const metadata: Metadata = { title: "Convite" };

export default function ConvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <AuthShell
      title="Convite para obra"
      description="Você foi convidado para acompanhar uma obra no kullAi. Ao aceitar, ela aparece na sua lista de obras."
    >
      <Suspense>
        <ConviteContent params={params} />
      </Suspense>
    </AuthShell>
  );
}

async function ConviteContent({ params }: Pick<PageProps<"/convite/[token]">, "params">) {
  const { token } = await params;
  return <AceitarConviteForm token={token} />;
}
