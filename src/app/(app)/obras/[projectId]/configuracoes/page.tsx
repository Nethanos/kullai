import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck } from "lucide-react";
import { AutoApprovalForm } from "@/components/auto-approval-form";
import { ConfirmActionButton, InviteGenerator, CopyButton } from "@/components/config-actions";
import { ListSkeleton } from "@/components/list-skeleton";
import { ProjectForm } from "@/components/project-form";
import { SectionHeader } from "@/components/page-header";
import { getAppEnv } from "@/env";
import { listPendingInvites, listMembers } from "@/lib/db/projects";
import { formatDateTime } from "@/lib/format";
import { getProjectContext } from "@/lib/projects/context";
import {
  changeProjectStatusAction,
  updateProjectAction,
  createInviteAction,
  regenerateLinkCodeAction,
  removeMemberAction,
  revokeInviteAction,
  leaveProjectAction,
  saveAutoApprovalAction,
} from "../../actions";

export const metadata: Metadata = { title: "Configurações da obra" };

export default function SettingsPage({ params }: PageProps<"/obras/[projectId]/configuracoes">) {
  return (
    <>
      <SectionHeader title="Configurações" description="Dados da obra, grupo do WhatsApp, aprovação automática e quem tem acesso." />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Settings params={params} />
      </Suspense>
    </>
  );
}

function Block({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id ?? title}-title`} className="scroll-mt-4 rounded-lg border border-linha bg-papel p-4 lg:mb-4 lg:break-inside-avoid">
      <h3 id={`${id ?? title}-title`} className="mb-3 font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

async function Settings({ params }: Pick<PageProps<"/obras/[projectId]/configuracoes">, "params">) {
  const { projectId } = await params;
  const { db, user, project } = await getProjectContext(projectId);
  const isOwner = project.role === "owner";
  const [members, invites] = await Promise.all([
    listMembers(db, project.id),
    isOwner ? listPendingInvites(db, project.id) : Promise.resolve([]),
  ]);
  const kullaiNumber = getAppEnv().KULLAI_WHATSAPP_NUMBER;

  return (
    <div className="space-y-4 px-4 lg:columns-2 lg:gap-4 lg:space-y-0">
      <Block id="whatsapp" title="Grupo do WhatsApp">
        {project.whatsapp_group_jid ? (
          <>
            <p className="flex items-center gap-2 text-sm font-medium text-prumo">
              <CircleCheck className="size-4" aria-hidden />
              Grupo vinculado. Mensagens novas entram na Triagem.
            </p>
            {isOwner ? (
              <div className="mt-4">
                <ConfirmActionButton
                  action={regenerateLinkCodeAction.bind(null, project.id)}
                  label="Trocar de grupo"
                  confirmText="O grupo atual deixa de ser lido e você recebe um novo código para vincular outro grupo. Continuar?"
                />
              </div>
            ) : null}
          </>
        ) : project.status === "archived" ? (
          <p className="text-sm text-lapis">Obra arquivada: reative para vincular um grupo.</p>
        ) : project.link_code ? (
          <>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">
              <li>
                Adicione {kullaiNumber ? <strong>{kullaiNumber}</strong> : "o número do kullAi"} ao grupo da obra.
              </li>
              <li>Envie no grupo a mensagem com o código abaixo.</li>
              <li>Em alguns segundos o grupo fica vinculado. Ninguém recebe resposta no grupo.</li>
            </ol>
            <p className="mt-3 text-sm text-lapis">
              Avise os participantes de que o grupo passa a ser lido pelo kullAi. Veja os{" "}
              <Link href="/termos#grupos" className="font-semibold text-grafite underline underline-offset-4">
                termos de uso
              </Link>
              .
            </p>
            <div className="mt-4 flex items-center gap-3">
              <p className="wide flex-1 rounded-md bg-concreto px-3 py-2 text-center text-xl font-bold tracking-wider tabular-nums">
                {project.link_code}
              </p>
              <CopyButton value={project.link_code} label="Copiar" />
            </div>
          </>
        ) : (
          <p className="text-sm text-lapis">Nenhum código ativo. Peça ao dono da obra para gerar um.</p>
        )}
      </Block>

      <Block id="aprovacao-automatica" title="Aprovação automática">
        <AutoApprovalForm
          action={saveAutoApprovalAction}
          projectId={project.id}
          enabledTypes={project.auto_approve_types}
          readOnly={!isOwner}
        />
      </Block>

      <Block title="Dados da obra">
        <ProjectForm
          action={updateProjectAction}
          projectId={project.id}
          submitLabel="Salvar alterações"
          readOnly={!isOwner}
          values={{
            name: project.name,
            address: project.address,
            planned_budget: project.planned_budget,
            start_date: project.start_date,
            expected_end_date: project.expected_end_date,
          }}
        />
      </Block>

      <Block title="Pessoas com acesso">
        <ul className="divide-y divide-linha">
          {members.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {member.name ?? member.email}
                  {member.userId === user.id ? <span className="font-normal text-lapis"> (você)</span> : null}
                </p>
                {member.name ? <p className="truncate text-xs text-lapis">{member.email}</p> : null}
              </div>
              <span className="text-xs text-lapis">{member.role === "owner" ? "Dono" : "Membro"}</span>
              {isOwner && member.role !== "owner" ? (
                <ConfirmActionButton
                  action={removeMemberAction.bind(null, project.id, member.userId)}
                  label="Remover"
                  variant="danger"
                  confirmText={`Remover ${member.email} desta obra?`}
                />
              ) : null}
            </li>
          ))}
        </ul>

        {isOwner ? (
          <div className="mt-4 border-t border-linha pt-4">
            <InviteGenerator projectId={project.id} action={createInviteAction} />
            {invites.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-medium">Convites ainda não usados</p>
                <ul className="mt-1 divide-y divide-linha">
                  {invites.map((invite) => (
                    <li key={invite.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-lapis">Válido até {formatDateTime(invite.expiresAt)}</span>
                      <ConfirmActionButton
                        action={revokeInviteAction.bind(null, project.id, invite.id)}
                        label="Cancelar"
                        confirmText="Cancelar este convite? O link deixa de funcionar."
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-4 border-t border-linha pt-4">
            <ConfirmActionButton
              action={leaveProjectAction.bind(null, project.id)}
              label="Sair desta obra"
              variant="danger"
              confirmText="Você perde o acesso a esta obra até receber um novo convite. Sair?"
            />
          </div>
        )}
      </Block>

      {isOwner ? (
        <Block title={project.status === "active" ? "Arquivar obra" : "Reativar obra"}>
          <p className="mb-3 text-sm text-lapis">
            {project.status === "active"
              ? "Obra arquivada sai da lista principal e para de registrar mensagens do grupo. O histórico continua disponível."
              : "A obra volta para a lista e o grupo vinculado volta a ser lido."}
          </p>
          <ConfirmActionButton
            action={changeProjectStatusAction.bind(null, project.id, project.status === "active" ? "archived" : "active")}
            label={project.status === "active" ? "Arquivar obra" : "Reativar obra"}
            variant={project.status === "active" ? "danger" : "neutral"}
            confirmText={project.status === "active" ? "Arquivar esta obra?" : "Reativar esta obra?"}
          />
        </Block>
      ) : null}
    </div>
  );
}
