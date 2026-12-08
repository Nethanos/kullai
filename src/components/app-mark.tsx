/** Marca do kullAi (mesmo desenho de `src/app/icon.svg`). */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="12" fill="var(--color-grafite)" />
      <rect x="14" y="14" width="36" height="36" rx="3" fill="none" stroke="var(--color-papel)" strokeWidth="5" />
      <path d="M14 42 L42 14 H50 L14 50 Z" fill="var(--color-interdicao)" />
    </svg>
  );
}
