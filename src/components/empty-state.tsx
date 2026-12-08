import type { LucideIcon } from "lucide-react";

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-5 mt-6 rounded-lg border border-dashed border-linha px-6 py-10 text-center lg:max-w-2xl">
      <Icon className="mx-auto size-8 text-lapis" strokeWidth={1.5} aria-hidden />
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-[32ch] text-sm text-lapis">{children}</p>
    </div>
  );
}
