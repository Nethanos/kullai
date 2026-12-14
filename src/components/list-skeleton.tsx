export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-4" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-28 rounded-lg bg-papel/70 motion-safe:animate-skeleton" />
      ))}
    </div>
  );
}
