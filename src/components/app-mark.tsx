/**
 * kullAi mark: a speech bubble laid as a brick wall; the coloured brick is the message that
 * just became a record. Same drawing as `src/app/icon.svg` and `src/lib/app-icon.tsx`.
 */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="12" fill="var(--color-grafite)" />
      <path d="M12 11h21v15H12zM12 30h15v15h-5l-10 9zM31 30h21v15H31z" fill="var(--color-papel)" />
      <rect x="37" y="11" width="15" height="15" fill="var(--color-interdicao)" />
    </svg>
  );
}
