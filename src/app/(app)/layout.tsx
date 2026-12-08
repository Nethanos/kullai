export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md">{children}</main>;
}
