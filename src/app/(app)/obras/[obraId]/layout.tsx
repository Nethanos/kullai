import Link from "next/link";
import { Suspense } from "react";
import { Archive, ChevronLeft, MessageCircleWarning, Settings } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { ObraSwitcher } from "@/components/obra-switcher";
import { LogoutButton } from "@/components/page-header";
import { formatShortDate } from "@/lib/format";
import { getMinhasObras, getObraContext } from "@/lib/obras/context";

type Params = LayoutProps<"/obras/[obraId]">["params"];

export default function ObraLayout({ children, params }: LayoutProps<"/obras/[obraId]">) {
  return (
    <div className="pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <Suspense fallback={<div className="h-32" aria-hidden />}>
        <ObraHeader params={params} />
      </Suspense>
      {children}
      <Suspense fallback={null}>
        <ObraNav params={params} />
      </Suspense>
    </div>
  );
}

async function ObraNav({ params }: { params: Params }) {
  const { obraId } = await params;
  return <BottomNav obraId={obraId} />;
}

async function ObraHeader({ params }: { params: Params }) {
  const { obraId } = await params;
  const [{ obra }, obras] = await Promise.all([getObraContext(obraId), getMinhasObras()]);
  const opcoes = obras.map((o) => ({ id: o.id, nome: o.nome, endereco: o.endereco, arquivada: o.status === "arquivada" }));

  return (
    <header className="px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3">
      <div className="-mx-2 flex items-center gap-1">
        <Link
          href="/obras"
          className="mr-auto inline-flex items-center gap-1 rounded-md py-2 pr-3 pl-1 text-sm font-medium text-lapis hover:bg-papel hover:text-grafite"
        >
          <ChevronLeft className="size-5" aria-hidden />
          Todas as obras
        </Link>
        <Link
          href={`/obras/${obra.id}/configuracoes`}
          className="rounded-md p-2 text-lapis hover:bg-papel hover:text-grafite"
          aria-label="Configurações da obra"
          title="Configurações da obra"
        >
          <Settings className="size-5" aria-hidden />
        </Link>
        <LogoutButton />
      </div>

      <div className="mt-2">
        <ObraSwitcher obras={opcoes} currentId={obra.id} />
      </div>

      <div className="mt-1 flex gap-x-4 text-sm text-lapis">
        {obra.endereco ? <span className="min-w-0 truncate">{obra.endereco}</span> : null}
        {obra.data_entrega_prevista ? (
          <span className="shrink-0">Entrega {formatShortDate(obra.data_entrega_prevista)}</span>
        ) : null}
      </div>

      {obra.status === "arquivada" ? (
        <p className="mt-3 flex items-center gap-2 rounded-md bg-concreto px-3 py-2 text-sm text-grafite ring-1 ring-linha">
          <Archive className="size-4 shrink-0" aria-hidden />
          Obra arquivada: mensagens do grupo não são mais registradas.
        </p>
      ) : obra.whatsapp_group_jid === null ? (
        <Link
          href={`/obras/${obra.id}/configuracoes#whatsapp`}
          className="mt-3 flex items-center gap-2 rounded-md bg-trena-claro px-3 py-2 text-sm font-medium text-trena"
        >
          <MessageCircleWarning className="size-4 shrink-0" aria-hidden />
          Grupo do WhatsApp ainda não vinculado. Vincular agora
        </Link>
      ) : null}
    </header>
  );
}
