import { ImageResponse } from "next/og";

/** App icon (same drawing as `src/app/icon.svg`) rendered as PNG. */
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
          <path d="M12 11h21v15H12zM12 30h15v15h-5l-10 9zM31 30h21v15H31z" fill="#f8f8f5" />
          <rect x="37" y="11" width="15" height="15" fill="#c2361f" />
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": `public, max-age=86400, s-maxage=86400` } },
  );
}
