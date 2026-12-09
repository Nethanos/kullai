import Link from "next/link";
import { Check, ChevronLeft } from "lucide-react";
import { AppMark } from "@/components/app-mark";

/** What the product does, said once on the desktop panel. */
const POINTS = [
  "Gastos, pendências e o diário saem das mensagens do grupo da obra.",
  "Você confere o que a IA entendeu antes de registrar.",
  "Orçamento, travas e prazos de cada obra em um só lugar.",
];

/** `kullAi` typed, never drawn: the brand's wordmark (no signal colour, it is not a signal). */
function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`wide font-bold tracking-tight ${className}`}>kullAi</span>;
}

/**
 * Frame of the sign-in, sign-up, password and invite screens.
 * Phone: one column. Desktop (`lg`): a graphite panel with what kullAi does, the form on the right.
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
  back,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Link above the title, for screens reached from another one (e.g. back to sign-in). */
  back?: { href: string; label: string };
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between bg-grafite p-12 text-papel lg:flex">
        <div className="flex items-center gap-3">
          <AppMark className="size-10 rounded-xl ring-1 ring-papel/15" />
          <Wordmark className="text-2xl" />
        </div>
        <div className="max-w-md">
          <p className="wide text-[2.5rem] leading-[1.1] font-bold tracking-tight">A obra no grupo, organizada aqui.</p>
          <ul className="mt-8 space-y-4">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3 text-papel/70">
                <Check className="mt-0.5 size-5 shrink-0 text-papel" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-papel/70">Auditoria da reforma a partir do WhatsApp.</p>
      </aside>

      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-12 lg:max-w-[28rem]">
        <div className="flex items-center gap-3 lg:hidden">
          <AppMark className="size-10" />
          <Wordmark className="text-2xl" />
        </div>
        {back ? (
          <Link
            href={back.href}
            className="mt-6 -ml-1.5 inline-flex min-h-11 w-fit items-center gap-1 pr-2 text-sm font-medium text-lapis hover:text-grafite lg:mt-0"
          >
            <ChevronLeft className="size-5" aria-hidden />
            {back.label}
          </Link>
        ) : null}
        <h1 className={`wide text-3xl font-bold tracking-tight ${back ? "mt-2" : "mt-8 lg:mt-0"}`}>{title}</h1>
        <p className="mt-2 text-lapis">{description}</p>
        {children}
        {footer ? <div className="mt-8 space-y-2 text-sm text-lapis">{footer}</div> : null}
        <nav aria-label="Documentos legais" className="mt-10 flex gap-4 text-xs text-lapis">
          <Link href="/termos" className="inline-flex min-h-11 items-center hover:text-grafite">
            Termos de uso
          </Link>
          <Link href="/privacidade" className="inline-flex min-h-11 items-center hover:text-grafite">
            Política de privacidade
          </Link>
        </nav>
      </div>
    </div>
  );
}
