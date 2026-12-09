import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { AppMark } from "@/components/app-mark";

const fullDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export type LegalSection = { id: string; title: string; body: React.ReactNode };

/**
 * Frame of the legal documents (privacy policy, terms of use): public, readable without an account.
 * Phone: one column with the index folded at the top. Desktop (`lg`): sticky index on the left.
 */
export function LegalPage({
  title,
  summary,
  updatedAt,
  sections,
  related,
}: {
  title: string;
  /** Short plain-language summary shown above the full text. */
  summary: React.ReactNode;
  updatedAt: string;
  sections: readonly LegalSection[];
  /** The other legal document, linked at the end. */
  related: { href: string; label: string };
}) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-linha bg-papel">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3 lg:px-6">
          <Link href="/" className="flex min-h-11 items-center gap-2.5">
            <AppMark className="size-8" />
            <span className="wide text-lg font-bold tracking-tight">kullAi</span>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-lapis hover:text-grafite"
          >
            <ChevronLeft className="size-5" aria-hidden />
            Abrir o app
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 pt-8 pb-16 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12 lg:px-6 lg:pt-12">
        <nav aria-label="Seções" className="hidden lg:block">
          <div className="sticky top-8">
            <p className="text-sm font-semibold text-lapis">Nesta página</p>
            <ol className="mt-3 space-y-1 border-l border-linha">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="-ml-px block border-l border-transparent py-1 pl-3 text-sm text-lapis hover:border-grafite hover:text-grafite"
                  >
                    {index + 1}. {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <article className="max-w-[44rem]">
          <h1 className="wide text-[1.6rem] font-bold tracking-tight lg:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-lapis">
            Atualizada em <time dateTime={updatedAt}>{fullDate.format(new Date(`${updatedAt}T00:00:00Z`))}</time>
          </p>

          <div className="mt-6 rounded-lg border border-linha bg-papel p-4 text-[15px] leading-relaxed lg:p-5">
            <p className="text-sm font-semibold">Em resumo</p>
            <div className="mt-2 space-y-2 text-lapis">{summary}</div>
          </div>

          <details className="group mt-6 rounded-lg border border-linha bg-papel lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold">
              Índice
            </summary>
            <ol className="space-y-1 border-t border-linha px-4 py-3">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="block py-1.5 text-sm text-lapis hover:text-grafite">
                    {index + 1}. {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </details>

          <div className="mt-10 space-y-10">
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} className="scroll-mt-6">
                <h2 className="text-lg font-semibold">
                  {index + 1}. {section.title}
                </h2>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed">{section.body}</div>
              </section>
            ))}
          </div>

          <p className="mt-12 border-t border-linha pt-6 text-sm text-lapis">
            Leia também:{" "}
            <Link href={related.href} className="font-semibold text-grafite underline underline-offset-4">
              {related.label}
            </Link>
          </p>
        </article>
      </div>
    </div>
  );
}

/** Bulleted list inside a legal section. */
export function LegalList({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-lapis">{children}</ul>;
}

/** Inline link inside a legal section. */
export function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="font-semibold text-grafite underline underline-offset-4">
      {children}
    </a>
  );
}
