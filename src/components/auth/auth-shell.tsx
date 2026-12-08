import { AppMark } from "@/components/app-mark";

export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <AppMark className="size-11" />
      <h1 className="wide mt-6 text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-lapis">{description}</p>
      {children}
      {footer ? <div className="mt-8 space-y-2 text-sm text-lapis">{footer}</div> : null}
    </div>
  );
}
