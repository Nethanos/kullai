import { ImageResponse } from "next/og";

/** Ícone do app (mesmo desenho de `src/app/icon.svg`) renderizado em PNG. */
export function renderAppIcon(size: number, { padded }: { padded: boolean }): ImageResponse {
  const inner = padded ? Math.round(size * 0.8) : size;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1e2427",
        }}
      >
        <svg width={inner} height={inner} viewBox="0 0 64 64">
          <rect x="14" y="14" width="36" height="36" rx="3" fill="none" stroke="#f8f8f5" strokeWidth="5" />
          <path d="M14 42 L42 14 H50 L14 50 Z" fill="#c2361f" />
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": `public, max-age=86400, s-maxage=86400` } },
  );
}
