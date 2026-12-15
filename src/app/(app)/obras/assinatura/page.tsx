import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Check, ChevronLeft, CircleCheck, Lock } from "lucide-react";
import { ManageSubscriptionButton, SubscribeButton } from "@/components/billing-forms";
import { trialDaysLeft } from "@/components/billing-notice";
import { ListSkeleton } from "@/components/list-skeleton";
import { LogoutButton } from "@/components/page-header";
import { getBillingOverview, readOnlyMessage, type BillingOverview } from "@/lib/billing/access";
import { PLANS, PLAN_IDS, TRIAL_PROJECT_LIMIT, type PlanId } from "@/lib/billing/plans";
import { getStripe } from "@/lib/billing/stripe";
import { syncStripeCustomer } from "@/lib/billing/sync";
import { localDate } from "@/lib/dates";
import { formatBRL, formatShortDate } from "@/lib/format";
import { getSession } from "@/lib/projects/context";

export const metadata: Metadata = { title: "Assinatura" };

const PLAN_FEATURES: Record<PlanId, string[]> = {
  uma_obra: ["1 obra ativa no mês", "Convide quem quiser para acompanhar a obra"],
  profissional: ["Até 5 obras ativas no mês, cada uma com seu grupo", "Troca de obra em um toque, sem misturar custos"],
};

const reais = (centavos: number) => formatBRL(centavos / 100);
const day = (timestamp: string) => formatShortDate(localDate(new Date(timestamp)));

export default function BillingPage({ searchParams }: PageProps<"/obras/assinatura">) {
  return (
    <div className="mx-auto max-w-md pb-10 sm:max-w-xl lg:max-w-4xl lg:px-6">
      <header className="px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 lg:pt-8">
        <div className="-mx-2 flex items-center lg:hidden">
          <Link
            href="/obras"
            className="mr-auto inline-flex items-center gap-1 rounded-md py-2 pr-3 pl-1 text-sm font-medium text-lapis hover:bg-papel hover:text-grafite"
          >
            <ChevronLeft className="size-5" aria-hidden />
            Todas as obras
          </Link>
          <LogoutButton />
        </div>
        <h1 className="wide mt-2 text-[1.6rem] font-bold tracking-tight lg:mt-0">Assinatura</h1>
      </header>
      <Suspense fallback={<ListSkeleton rows={2} />}>
        <BillingContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * Back from Checkout: copy the subscription right away instead of waiting for the webhook,
 * so the page already shows the plan. Only for the user's own session.
 */
async function confirmCheckout(userId: string, sessionId: string): Promise<void> {
  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
    if (session.client_reference_id === userId && customer) await syncStripeCustomer(customer);
  } catch (error) {
    // The webhook syncs it anyway; the page just shows the previous state for a moment.
    console.warn("[billing] checkout confirmation failed", error);
  }
}

async function BillingContent({ searchParams }: Pick<PageProps<"/obras/assinatura">, "searchParams">) {
  const { db, user } = await getSession();
  const params = await searchParams;
  const backFromCheckout = params.checkout === "concluido";
  if (backFromCheckout && typeof params.session_id === "string") await confirmCheckout(user.id, params.session_id);

  const overview = await getBillingOverview(db);
  if (overview === null) return null;
  const canSubscribe = overview.state === "trial" || overview.state === "trial_ended" || overview.state === "canceled";

  return (
    <div className="space-y-6 px-4">
      {backFromCheckout ? <CheckoutNotice subscribed={overview.state === "subscribed"} /> : null}
      <StatusCard overview={overview} />

      {canSubscribe ? (
        <section aria-labelledby="planos">
          <h2 id="planos" className="text-lg font-semibold">
            {overview.state === "trial" ? "Escolha seu plano" : "Assine para voltar a usar"}
          </h2>
          <p className="mt-0.5 text-sm text-lapis">
            {overview.state === "trial" && trialDaysLeft(overview) >= 2
              ? "Os dias que faltam do teste continuam valendo: a primeira cobrança só acontece quando ele acabar."
              : "Cobrança mensal. Cancele quando quiser, sem multa."}
          </p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {PLAN_IDS.map((id) => (
              <PlanCard key={id} id={id} />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="como-funciona" className="text-sm text-lapis">
        <h2 id="como-funciona" className="font-semibold text-grafite">
          Como funciona a cobrança
        </h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>Pagamento com cartão de crédito, cobrado automaticamente todo mês.</li>
          <li>
            Ao mudar para o Profissional, o novo limite vale na hora e a diferença proporcional vem na próxima fatura. Ao voltar
            para Uma obra, a mudança vale no fim do ciclo já pago.
          </li>
          <li>Conta toda obra que ficou ativa em algum dia do ciclo: arquivar uma obra não libera a vaga até o próximo ciclo.</li>
          <li>Sem pagamento, as obras ficam só para leitura e as mensagens do grupo deixam de ser registradas.</li>
        </ul>
      </section>
    </div>
  );
}

function CheckoutNotice({ subscribed }: { subscribed: boolean }) {
  return subscribed ? (
    <p role="status" className="flex items-center gap-2 rounded-lg border border-prumo/30 bg-prumo-claro px-4 py-3 text-sm text-prumo">
      <CircleCheck className="size-4 shrink-0" aria-hidden />
      Assinatura confirmada.
    </p>
  ) : (
    <p role="status" className="rounded-lg border border-linha bg-papel px-4 py-3 text-sm">
      Recebemos seu pedido. A confirmação pode levar alguns instantes. Atualize a página para ver o plano.
    </p>
  );
}

function StatusCard({ overview }: { overview: BillingOverview }) {
  const plan = overview.plan ? PLANS[overview.plan] : null;
  const days = trialDaysLeft(overview);

  return (
    <section aria-label="Situação da assinatura" className="rounded-lg border border-linha bg-papel p-4">
      {overview.state === "subscribed" && plan ? (
        <>
          <p className="text-xs text-lapis">Seu plano</p>
          <p className="wide mt-0.5 text-lg font-bold tracking-tight">{plan.name}</p>
          <p className="text-sm text-lapis">
            <span className="tabular-nums">{reais(plan.amount)}</span> por mês
            {" · "}
            {overview.cancel_at
              ? `termina em ${day(overview.cancel_at)}`
              : overview.subscription_status === "trialing" && overview.current_period_end
                ? `primeira cobrança em ${day(overview.current_period_end)}`
                : overview.current_period_end
                  ? `renova em ${day(overview.current_period_end)}`
                  : "ativo"}
          </p>
        </>
      ) : overview.state === "trial" ? (
        <>
          <p className="text-xs text-lapis">Teste grátis</p>
          <p className="wide mt-0.5 text-lg font-bold tracking-tight">
            {days <= 1 ? "Termina amanhã" : `${days} dias restantes`}
          </p>
          <p className="text-sm text-lapis">
            Até {day(overview.trial_ends_at)}, com {TRIAL_PROJECT_LIMIT === 1 ? "1 obra ativa" : `até ${TRIAL_PROJECT_LIMIT} obras ativas`}.
          </p>
        </>
      ) : (
        <>
          <p className="text-xs text-lapis">Assinatura</p>
          <p className="wide mt-0.5 text-lg font-bold tracking-tight">
            {overview.state === "payment_pending"
              ? "Pagamento pendente"
              : overview.state === "canceled"
                ? "Assinatura encerrada"
                : "Teste encerrado"}
          </p>
        </>
      )}

      {overview.block_reason ? (
        <p role="status" className="mt-3 flex items-start gap-2 rounded bg-interdicao-claro px-3 py-2 text-sm font-medium text-interdicao">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {readOnlyMessage({ reason: overview.block_reason, is_owner: true })}
        </p>
      ) : null}

      {overview.project_limit > 0 ? (
        <p className="mt-3 border-t border-linha pt-3 text-sm">
          Obras ativas neste ciclo:{" "}
          <span className="font-semibold tabular-nums">
            {overview.cycle_projects} de {overview.project_limit}
          </span>
        </p>
      ) : null}

      {overview.has_customer && overview.state !== "trial" && overview.state !== "trial_ended" ? (
        <div className="mt-4">
          {overview.state === "payment_pending" ? (
            <ManageSubscriptionButton label="Regularizar pagamento" primary />
          ) : overview.state === "canceled" ? (
            <ManageSubscriptionButton label="Ver faturas" />
          ) : (
            <>
              <ManageSubscriptionButton label="Gerenciar assinatura" />
              <p className="mt-2 text-xs text-lapis">Troque de plano ou de forma de pagamento, veja faturas ou cancele.</p>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

function PlanCard({ id }: { id: PlanId }) {
  const plan = PLANS[id];
  const featured = id === "profissional";
  return (
    <article className={`flex flex-col rounded-lg border bg-papel p-5 ${featured ? "border-grafite" : "border-linha"}`}>
      <h3 className="wide text-lg font-bold tracking-tight">{plan.name}</h3>
      <p className="mt-0.5 text-sm text-lapis">{plan.description}</p>
      <p className="mt-4">
        <span className="wide text-[2rem] leading-none font-bold tracking-tight tabular-nums">{reais(plan.amount)}</span>
        <span className="text-sm text-lapis"> por mês</span>
      </p>
      <ul className="mt-4 mb-5 space-y-1.5 text-sm">
        {PLAN_FEATURES[id].map((feature) => (
          <li key={feature} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            {feature}
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        <SubscribeButton plan={id} label={`Assinar ${plan.name}`} primary={featured} />
      </div>
    </article>
  );
}
