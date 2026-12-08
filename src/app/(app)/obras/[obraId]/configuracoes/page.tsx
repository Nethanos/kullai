import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck } from "lucide-react";
import { AprovacaoAutomaticaForm } from "@/components/aprovacao-automatica-form";
import { ConfirmActionButton, ConviteGenerator, CopyButton } from "@/components/config-actions";
import { ListSkeleton } from "@/components/list-skeleton";
import { ObraForm } from "@/components/obra-form";
import { SectionHeader } from "@/components/page-header";
import { getAppEnv } from "@/env";
import { listConvitesPendentes, listMembros } from "@/lib/db/obras";
import { formatDateTime } from "@/lib/format";
import { getObraContext } from "@/lib/obras/context";
import {
  alterarStatusObraAction,
  atualizarObraAction,
  gerarConviteAction,
  regenerarCodigoAction,
  removerMembroAction,
  revogarConviteAction,
  sairDaObraAction,
  salvarAprovacaoAutomaticaAction,
} from "../../actions";

export const metadata: Metadata = { title: "Configurações da obra" };

export default function ConfiguracoesPage({ params }: PageProps<"/obras/[obraId]/configuracoes">) {
  return (
    <>
      <SectionHeader title="Configurações" description="Dados da obra, grupo do WhatsApp, aprovação automática e quem tem acesso." />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Configuracoes params={params} />
      </Suspense>
    </>
  );
}

function Bloco({ id, titulo, children }: { id?: string; titulo: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id ?? titulo}-titulo`} className="scroll-mt-4 rounded-lg border border-linha bg-papel p-4">
      <h3 id={`${id ?? titulo}-titulo`} className="mb-3 font-semibold">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

async function Configuracoes({ params }: Pick<PageProps<"/obras/[obraId]/configuracoes">, "params">) {
  const { obraId } = await params;
  const { db, user, obra } = await getObraContext(obraId);
  const dono = obra.papel === "dono";
  const [membros, convites] = await Promise.all([
    listMembros(db, obra.id),
    dono ? listConvitesPendentes(db, obra.id) : Promise.resolve([]),
  ]);
  const numeroKullai = getAppEnv().KULLAI_WHATSAPP_NUMBER;

  return (
    <div className="space-y-4 px-4">
      <Bloco id="whatsapp" titulo="Grupo do WhatsApp">
        {obra.whatsapp_group_jid ? (
          <>
            <p className="flex items-center gap-2 text-sm font-medium text-prumo">
              <CircleCheck className="size-4" aria-hidden />
              Grupo vinculado. Mensagens novas entram na Triagem.
            </p>
            {dono ? (
              <div className="mt-4">
                <ConfirmActionButton
                  action={regenerarCodigoAction.bind(null, obra.id)}
                  label="Trocar de grupo"
                  confirmText="O grupo atual deixa de ser lido e você recebe um novo código para vincular outro grupo. Continuar?"
                />
              </div>
            ) : null}
          </>
        ) : obra.status === "arquivada" ? (
          <p className="text-sm text-lapis">Obra arquivada: reative para vincular um grupo.</p>
        ) : obra.codigo_vinculo ? (
          <>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">
              <li>
                Adicione {numeroKullai ? <strong>{numeroKullai}</strong> : "o número do kullAi"} ao grupo da obra.
              </li>
              <li>Envie no grupo a mensagem com o código abaixo.</li>
              <li>Em alguns segundos o grupo fica vinculado. Ninguém recebe resposta no grupo.</li>
            </ol>
            <div className="mt-4 flex items-center gap-3">
              <p className="wide flex-1 rounded-md bg-concreto px-3 py-2 text-center text-xl font-bold tracking-wider tabular-nums">
                {obra.codigo_vinculo}
              </p>
              <CopyButton value={obra.codigo_vinculo} label="Copiar" />
            </div>
          </>
        ) : (
          <p className="text-sm text-lapis">Nenhum código ativo. Peça ao dono da obra para gerar um.</p>
        )}
      </Bloco>

      <Bloco id="aprovacao-automatica" titulo="Aprovação automática">
        <AprovacaoAutomaticaForm
          action={salvarAprovacaoAutomaticaAction}
          obraId={obra.id}
          ativos={obra.aprovacao_automatica}
          readOnly={!dono}
        />
      </Bloco>

      <Bloco titulo="Dados da obra">
        <ObraForm
          action={atualizarObraAction}
          obraId={obra.id}
          submitLabel="Salvar alterações"
          readOnly={!dono}
          values={{
            nome: obra.nome,
            endereco: obra.endereco,
            orcamento_previsto: obra.orcamento_previsto,
            data_inicio: obra.data_inicio,
            data_entrega_prevista: obra.data_entrega_prevista,
          }}
        />
      </Bloco>

      <Bloco titulo="Pessoas com acesso">
        <ul className="divide-y divide-linha">
          {membros.map((membro) => (
            <li key={membro.userId} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {membro.nome ?? membro.email}
                  {membro.userId === user.id ? <span className="font-normal text-lapis"> (você)</span> : null}
                </p>
                {membro.nome ? <p className="truncate text-xs text-lapis">{membro.email}</p> : null}
              </div>
              <span className="text-xs text-lapis">{membro.papel === "dono" ? "Dono" : "Membro"}</span>
              {dono && membro.papel !== "dono" ? (
                <ConfirmActionButton
                  action={removerMembroAction.bind(null, obra.id, membro.userId)}
                  label="Remover"
                  variant="perigo"
                  confirmText={`Remover ${membro.email} desta obra?`}
                />
              ) : null}
            </li>
          ))}
        </ul>

        {dono ? (
          <div className="mt-4 border-t border-linha pt-4">
            <ConviteGenerator obraId={obra.id} action={gerarConviteAction} />
            {convites.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-medium">Convites ainda não usados</p>
                <ul className="mt-1 divide-y divide-linha">
                  {convites.map((convite) => (
                    <li key={convite.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-lapis">Válido até {formatDateTime(convite.expiresAt)}</span>
                      <ConfirmActionButton
                        action={revogarConviteAction.bind(null, obra.id, convite.id)}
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
              action={sairDaObraAction.bind(null, obra.id)}
              label="Sair desta obra"
              variant="perigo"
              confirmText="Você perde o acesso a esta obra até receber um novo convite. Sair?"
            />
          </div>
        )}
      </Bloco>

      {dono ? (
        <Bloco titulo={obra.status === "ativa" ? "Arquivar obra" : "Reativar obra"}>
          <p className="mb-3 text-sm text-lapis">
            {obra.status === "ativa"
              ? "Obra arquivada sai da lista principal e para de registrar mensagens do grupo. O histórico continua disponível."
              : "A obra volta para a lista e o grupo vinculado volta a ser lido."}
          </p>
          <ConfirmActionButton
            action={alterarStatusObraAction.bind(null, obra.id, obra.status === "ativa" ? "arquivada" : "ativa")}
            label={obra.status === "ativa" ? "Arquivar obra" : "Reativar obra"}
            variant={obra.status === "ativa" ? "perigo" : "neutro"}
            confirmText={obra.status === "ativa" ? "Arquivar esta obra?" : "Reativar esta obra?"}
          />
        </Bloco>
      ) : null}
    </div>
  );
}
