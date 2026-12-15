import Link from "next/link";
import { Clock, Lock } from "lucide-react";
import { getBillingOverview, getProjectAccess, readOnlyMessage, type BillingOverview } from "@/lib/billing/access";
import type { Db } from "@/lib/db/client";

/** Days the trial warning is shown before it ends. */
const TRIAL_WARNING_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export function trialDaysLeft(overview: Pick<BillingOverview, "trial_ends_at">, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(overview.trial_ends_at).getTime() - now) / DAY_MS));
}

function ReadOnlyBox({ message, showLink, className = "" }: { message: string; showLink: boolean; className?: string }) {
  return (
    <div role="status" className={`flex items-start gap-2 rounded-md bg-interdicao-claro px-3 py-2 text-sm font-medium text-interdicao lg:w-fit ${className}`}>
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {message}
        {showLink ? (
          <>
            {" "}
            <Link href="/obras/assinatura" className="font-semibold underline underline-offset-2">
              Ver assinatura
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}

function TrialBox({ days, className = "" }: { days: number; className?: string }) {
  const when = days <= 1 ? "termina amanhã" : `termina em ${days} dias`;
  return (
    <Link
      href="/obras/assinatura"
      className={`flex items-center gap-2 rounded-md bg-trena-claro px-3 py-2 text-sm font-medium text-trena lg:w-fit ${className}`}
    >
      <Clock className="size-4 shrink-0" aria-hidden />
      Seu teste grátis {when}. Escolher plano
    </Link>
  );
}

/** Account notice for the project list: read-only, or the trial about to end. */
export async function AccountBillingNotice({ db, className }: { db: Db; className?: string }) {
  const overview = await getBillingOverview(db);
  if (overview === null) return null;
  if (overview.block_reason) {
    return <ReadOnlyBox message={readOnlyMessage({ reason: overview.block_reason, is_owner: true })} showLink className={className} />;
  }
  const days = trialDaysLeft(overview);
  return overview.state === "trial" && days <= TRIAL_WARNING_DAYS ? <TrialBox days={days} className={className} /> : null;
}

/** Project notice: read-only for owner and members; the trial warning only for the owner. */
export async function ProjectBillingNotice({ db, projectId, className }: { db: Db; projectId: string; className?: string }) {
  const access = await getProjectAccess(db, projectId);
  if (access === null) return null;
  if (!access.can_write) return <ReadOnlyBox message={readOnlyMessage(access)} showLink={access.is_owner} className={className} />;
  if (!access.is_owner) return null;
  const overview = await getBillingOverview(db);
  if (overview === null) return null;
  const days = trialDaysLeft(overview);
  return overview.state === "trial" && days <= TRIAL_WARNING_DAYS ? <TrialBox days={days} className={className} /> : null;
}
