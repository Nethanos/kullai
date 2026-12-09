import type { Metadata } from "next";
import { LegalLink, LegalList, LegalPage, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL_ENTITY, LEGAL_UPDATED_AT } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Termos de uso",
  description: "As regras de uso do kullAi: conta, obras, grupos de WhatsApp vinculados e inteligência artificial.",
};

const { name, cnpj, city, supportEmail } = LEGAL_ENTITY;
const mailto = `mailto:${supportEmail}`;

const SECTIONS: readonly LegalSection[] = [
  {
    id: "aceitacao",
    title: "Aceitação",
    body: (
      <>
        <p>
          Estes termos regem o uso do kullAi, serviço operado por {name}, CNPJ {cnpj}. Ao criar uma conta ou usar o
          kullAi, você concorda com estes termos e com a{" "}
          <LegalLink href="/privacidade">Política de privacidade</LegalLink>.
        </p>
        <p>Se você não concorda, não use o serviço.</p>
      </>
    ),
  },
  {
    id: "servico",
    title: "O que é o kullAi",
    body: (
      <>
        <p>
          O kullAi organiza o acompanhamento de obras e reformas a partir dos grupos de WhatsApp de cada obra. Com o
          número do kullAi no grupo, as mensagens novas são lidas por inteligência artificial e viram sugestões de
          gastos, pendências, diário e listas de materiais, que você confere na Triagem.
        </p>
        <p>
          O kullAi só lê: nunca responde nem envia mensagens nos grupos. O kullAi não tem relação com o WhatsApp ou a
          Meta, que não patrocinam nem endossam o serviço.
        </p>
      </>
    ),
  },
  {
    id: "conta",
    title: "Sua conta",
    body: (
      <LegalList>
        <li>Você precisa ter 18 anos ou mais e informar dados verdadeiros.</li>
        <li>
          Guarde sua senha com cuidado. Você responde pelo que for feito com a sua conta; avise-nos se suspeitar de uso
          indevido.
        </li>
        <li>A conta é pessoal. Para dar acesso a outras pessoas, convide-as para a obra.</li>
      </LegalList>
    ),
  },
  {
    id: "obras",
    title: "Obras, membros e convites",
    body: (
      <LegalList>
        <li>Quem cria a obra é o responsável por ela e decide quem entra, por convite.</li>
        <li>Todos os membros de uma obra veem os registros, documentos e mensagens de origem daquela obra.</li>
        <li>
          O responsável pode arquivar a obra, desvincular o grupo e remover membros a qualquer momento, nas
          Configurações da obra.
        </li>
      </LegalList>
    ),
  },
  {
    id: "grupos",
    title: "Grupos de WhatsApp vinculados",
    body: (
      <>
        <p>Ao vincular um grupo a uma obra, você declara que:</p>
        <LegalList>
          <li>é administrador do grupo ou tem autorização de quem administra para adicionar o número do kullAi;</li>
          <li>
            avisou os participantes de que o grupo é lido pelo kullAi para organizar a obra e de que podem pedir a
            exclusão do que veio das mensagens deles;
          </li>
          <li>usa o grupo para assuntos da obra e não para enviar dados sensíveis de terceiros.</li>
        </LegalList>
        <p>
          Nesse uso, você é o controlador dos dados dos participantes e o kullAi trata esses dados em seu nome, como
          descrito na Política de privacidade. Para parar a leitura, desvincule o grupo nas Configurações da obra ou
          remova o número do kullAi do grupo.
        </p>
      </>
    ),
  },
  {
    id: "inteligencia-artificial",
    title: "Inteligência artificial",
    body: (
      <>
        <p>
          A inteligência artificial pode entender errado valores, datas, itens ou o tipo de uma mensagem. Os registros
          sugeridos não substituem a conferência de notas fiscais, contratos e comprovantes, nem a orientação de
          profissionais habilitados.
        </p>
        <p>
          Confira os registros antes de usá-los em pagamentos, prestação de contas ou decisões da obra. Se você ativar a
          aprovação automática de algum tipo de registro, eles entram sem conferência, e cabe a você revisá-los depois.
        </p>
      </>
    ),
  },
  {
    id: "uso",
    title: "Uso permitido",
    body: (
      <>
        <p>Não é permitido usar o kullAi para:</p>
        <LegalList>
          <li>ler grupos sem autorização ou para fins alheios à obra;</li>
          <li>enviar conteúdo ilegal, que viole direitos de terceiros ou que contenha código malicioso;</li>
          <li>tentar acessar obras, contas ou dados de outros usuários;</li>
          <li>sobrecarregar, copiar, fazer engenharia reversa ou revender o serviço.</li>
        </LegalList>
        <p>Se isso acontecer, podemos suspender ou encerrar a conta, como descrito abaixo.</p>
      </>
    ),
  },
  {
    id: "conteudo",
    title: "Seu conteúdo",
    body: (
      <>
        <p>
          Os dados das suas obras, as mensagens e os documentos continuam sendo seus. Você nos autoriza a guardá-los e
          processá-los apenas para prestar o serviço, inclusive enviando-os aos fornecedores listados na Política de
          privacidade.
        </p>
        <p>Não usamos o conteúdo das suas obras para treinar modelos de inteligência artificial nem para publicidade.</p>
      </>
    ),
  },
  {
    id: "disponibilidade",
    title: "Disponibilidade e serviços de terceiros",
    body: (
      <>
        <p>
          Trabalhamos para manter o kullAi disponível, mas ele pode ficar fora do ar por manutenção, falhas ou
          problemas de fornecedores.
        </p>
        <p>
          A leitura dos grupos depende do WhatsApp. Mudanças, limites ou bloqueios do WhatsApp podem atrasar ou
          interromper a leitura de mensagens, sem que isso dependa de nós. Mensagens enviadas enquanto o grupo não
          estava vinculado ou enquanto a leitura estava interrompida podem não ser processadas.
        </p>
      </>
    ),
  },
  {
    id: "preco",
    title: "Preço",
    body: (
      <p>
        Planos, preços e formas de pagamento, quando houver, são informados no app antes da contratação. Nenhuma
        cobrança é feita sem a sua aceitação, e mudanças de preço são avisadas com pelo menos 30 dias de antecedência.
      </p>
    ),
  },
  {
    id: "responsabilidade",
    title: "Responsabilidade",
    body: (
      <>
        <p>
          O kullAi é uma ferramenta de organização. Não respondemos por decisões tomadas com base em registros que não
          foram conferidos, pela execução da obra, por pagamentos a terceiros ou pelo conteúdo que os participantes
          enviam nos grupos.
        </p>
        <p>
          Nada nestes termos limita direitos garantidos por lei, inclusive pelo Código de Defesa do Consumidor quando
          ele se aplicar.
        </p>
      </>
    ),
  },
  {
    id: "encerramento",
    title: "Suspensão e encerramento",
    body: (
      <>
        <p>
          Você pode encerrar sua conta a qualquer momento, pedindo pelo <LegalLink href={mailto}>{supportEmail}</LegalLink>.
          Os dados são apagados como descrito na Política de privacidade.
        </p>
        <p>
          Podemos suspender ou encerrar uma conta que viole estes termos ou a lei. Salvo em caso de violação grave ou
          ordem de autoridade, avisaremos antes e daremos prazo para você baixar seus documentos.
        </p>
      </>
    ),
  },
  {
    id: "propriedade",
    title: "Propriedade intelectual",
    body: (
      <p>
        A marca kullAi, o software e o design do serviço pertencem a {name}. Estes termos dão a você uma licença pessoal,
        não exclusiva e intransferível para usar o kullAi enquanto sua conta estiver ativa.
      </p>
    ),
  },
  {
    id: "mudancas",
    title: "Mudanças nestes termos",
    body: (
      <p>
        Podemos atualizar estes termos. A data no topo mostra a versão em vigor. Mudanças relevantes serão avisadas por
        email ou no app antes de valerem; se você continuar usando o kullAi depois disso, as novas regras passam a valer
        para você.
      </p>
    ),
  },
  {
    id: "lei-e-foro",
    title: "Lei aplicável e foro",
    body: (
      <p>
        Estes termos seguem a lei brasileira. Se você usa o kullAi como consumidor, as disputas podem ser levadas ao
        foro do seu domicílio. Nos demais casos, fica eleito o foro da comarca de {city}.
      </p>
    ),
  },
  {
    id: "contato",
    title: "Contato",
    body: (
      <p>
        Dúvidas sobre estes termos: <LegalLink href={mailto}>{supportEmail}</LegalLink>.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Termos de uso"
      updatedAt={LEGAL_UPDATED_AT}
      sections={SECTIONS}
      related={{ href: "/privacidade", label: "Política de privacidade" }}
      summary={
        <>
          <p>
            O kullAi lê o grupo de WhatsApp da obra e sugere registros; você confere o que a IA entendeu antes de usar.
          </p>
          <p>
            Vincule só grupos que você administra ou em que tem autorização, e avise os participantes. Seus dados
            continuam seus.
          </p>
        </>
      }
    />
  );
}
