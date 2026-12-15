import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { PLAN_IDS } from "./plans";

export const BLOCK_REASONS = ["trial_ended", "canceled", "payment_pending", "over_limit"] as const;
export type BlockReason = (typeof BLOCK_REASONS)[number];

const BillingOverviewSchema = z.object({
  state: z.enum(["subscribed", "trial", "payment_pending", "canceled", "trial_ended"]),
  plan: z.enum(PLAN_IDS).nullable(),
  subscription_status: z.string().nullable(),
  project_limit: z.number().int(),
  active_projects: z.number().int(),
  cycle_projects: z.number().int(),
  trial_ends_at: z.string(),
  current_period_end: z.string().nullable(),
  cancel_at: z.string().nullable(),
  has_customer: z.boolean(),
  block_reason: z.enum(BLOCK_REASONS).nullable(),
});
export type BillingOverview = z.infer<typeof BillingOverviewSchema>;

/** The signed-in user's plan, trial and usage (`billing_overview()` in the database). */
export async function getBillingOverview(db: Db): Promise<BillingOverview | null> {
  const { data, error } = await db.rpc("billing_overview");
  if (error) throw error;
  if (data === null) return null;
  return BillingOverviewSchema.parse(data);
}

const ProjectAccessSchema = z.object({
  can_write: z.boolean(),
  reason: z.enum(BLOCK_REASONS).nullable(),
  is_owner: z.boolean(),
});
export type ProjectAccess = z.infer<typeof ProjectAccessSchema>;

/** Whether the project can be edited, from its owner's billing. Null: not a member. */
export async function getProjectAccess(db: Db, projectId: string): Promise<ProjectAccess | null> {
  const { data, error } = await db.rpc("project_access", { p_project: projectId });
  if (error) throw error;
  if (data === null) return null;
  return ProjectAccessSchema.parse(data);
}

const OWNER_MESSAGES: Record<BlockReason, string> = {
  trial_ended: "Seu teste grátis terminou. Escolha um plano para voltar a editar e registrar mensagens.",
  canceled: "Sua assinatura foi encerrada. Assine de novo para voltar a editar e registrar mensagens.",
  payment_pending: "O pagamento da assinatura não foi confirmado. Regularize para voltar a editar e registrar mensagens.",
  over_limit: "Você tem mais obras ativas do que o seu plano permite. Arquive obras ou mude de plano para voltar a editar.",
};

/** Why the project is read-only, worded for the person looking at it. */
export function readOnlyMessage(access: Pick<ProjectAccess, "reason" | "is_owner">): string {
  if (access.reason === null) return "";
  return access.is_owner
    ? OWNER_MESSAGES[access.reason]
    : "Esta obra está só para leitura até o dono regularizar a assinatura do kullAi.";
}

/**
 * Guard for server actions that change a project. Returns the error to show, or null when the
 * project can be edited. Archiving and member removal do not call this: they stay available.
 */
export async function projectWriteError(db: Db, projectId: string): Promise<string | null> {
  const access = await getProjectAccess(db, projectId);
  if (access === null) return "Obra não encontrada.";
  return access.can_write ? null : readOnlyMessage(access);
}

/** Turns the database's plan errors into a message, or null when it is another error. */
export function planLimitMessage(error: unknown): string | null {
  const message = error instanceof Error ? error.message : typeof error === "object" && error !== null && "message" in error ? String(error.message) : "";
  if (message.includes("kullai:plan_limit")) {
    return "Seu plano já usou todas as obras ativas deste ciclo. Obras arquivadas no ciclo continuam contando. Mude de plano ou espere o próximo ciclo.";
  }
  if (message.includes("kullai:billing_inactive")) {
    return "Sua assinatura não está ativa. Escolha um plano para criar ou reativar obras.";
  }
  return null;
}
