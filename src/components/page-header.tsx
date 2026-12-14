import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";

/**
 * Section title inside a project. On phones the project name is the screen title, so this is a
 * section heading; on desktop the project lives in the sidebar and this is the page title.
 */
export function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-5 pt-2 pb-4 lg:pt-4 lg:pb-6">
      <h2 className="text-lg font-semibold lg:wide lg:text-[1.6rem] lg:leading-8 lg:font-bold lg:tracking-tight">{title}</h2>
      <p className="mt-0.5 text-sm text-lapis">{description}</p>
    </div>
  );
}

/** `labeled`: icon and text, for the desktop sidebar; otherwise icon only. */
export function LogoutButton({ labeled = false }: { labeled?: boolean }) {
  if (labeled) {
    return (
      <form action={logoutAction}>
        <button
          type="submit"
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-[15px] font-medium text-lapis hover:bg-papel/70 hover:text-grafite"
        >
          <LogOut className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
          Sair da conta
        </button>
      </form>
    );
  }
  return (
    <form action={logoutAction}>
      <button
        type="submit"
        className="rounded-md p-2 text-lapis hover:bg-papel hover:text-grafite"
        aria-label="Sair da conta"
        title="Sair da conta"
      >
        <LogOut className="size-5" aria-hidden />
      </button>
    </form>
  );
}
