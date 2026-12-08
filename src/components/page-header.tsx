import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";

/** Section title inside a project (the project name lives in the header). */
export function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-5 pt-2 pb-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-0.5 text-sm text-lapis">{description}</p>
    </div>
  );
}

export function LogoutButton() {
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
