import type { Metadata } from "next";
import { LegalLink, LegalList, LegalPage, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL_ENTITY, LEGAL_UPDATED_AT } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Como o kullAi trata os dados da sua conta, das suas obras e das mensagens dos grupos vinculados.",
};

const { name, cnpj, privacyEmail } = LEGAL_ENTITY;
const mailto = `mailto:${privacyEmail}`;

const SECTIONS: readonly LegalSection[] = [
  {
    id: "quem-somos",
    title: "Quem somos",
    body: (
      <>
        <p>
          O kullAi é operado por {name}, CNPJ {cnpj}, que é a controladora dos dados pessoais tratados para criar e
          manter sua conta, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD).
        </p>
        <p>
          Nas mensagens dos grupos de WhatsApp vinculados a uma obra, quem decide vincular o grupo e para que usar as
          informações é o responsável pela obra. Nesse caso, ele é o controlador e o kullAi trata os dados em nome
          dele, como operador.
        </p>
        <p>
          Canal do encarregado de dados, para qualquer assunto sobre seus dados pessoais:{" "}
          <LegalLink href={mailto}>{privacyEmail}</LegalLink>.
        </p>
      </>
    ),
  },
  {
    id: "a-quem-se-aplica",
    title: "A quem esta política se aplica",
    body: (
      <LegalList>
        <li>Quem cria uma conta no kullAi, com email e senha ou com o Google.</li>
        <li>Quem entra numa obra por convite de outro usuário.</li>
        <li>
          Quem participa de um grupo de WhatsApp vinculado a uma obra, mesmo sem ter conta no kullAi (por exemplo,
          empreiteiros, fornecedores e prestadores de serviço).
        </li>
      </LegalList>
    ),
  },
  {
    id: "dados",
    title: "Quais dados tratamos",
    body: (
      <>
        <p className="font-semibold">Da sua conta</p>
        <LegalList>
          <li>Nome e email.</li>
          <li>Senha, guardada apenas em forma cifrada pelo nosso provedor de autenticação; nós não temos acesso a ela.</li>
          <li>Se você entra com o Google: nome, email e o identificador da conta Google.</li>
        </LegalList>
        <p className="font-semibold">Das suas obras</p>
        <LegalList>
          <li>Nome, endereço, orçamento previsto e datas da obra.</li>
          <li>Membros e convites de cada obra.</li>
          <li>Gastos, pendências, diário, listas de materiais, notas e documentos que você registra ou aprova.</li>
        </LegalList>
        <p className="font-semibold">Das mensagens dos grupos vinculados</p>
        <LegalList>
          <li>Texto, áudio, foto e documento (PDF, Word e planilha) enviados no grupo depois do vínculo.</li>
          <li>Nome de exibição no WhatsApp ou, quando não há nome, o número de quem enviou, e a data e hora da mensagem.</li>
        </LegalList>
        <p>
          Toda mensagem nova do grupo é analisada pela inteligência artificial para saber se trata da obra. As que não
          são gasto, pendência, diário ou lista de materiais são descartadas e não ficam guardadas. Dos áudios
          guardamos só a transcrição, nunca o áudio. Fotos ficam guardadas só quando viram um registro (como uma nota
          fiscal ou um recibo); documentos ficam guardados na aba Documentos da obra.
        </p>
        <p className="font-semibold">Do uso do serviço</p>
        <LegalList>
          <li>Endereço IP, data e hora de acesso e informações do navegador, como exige o Marco Civil da Internet.</li>
          <li>Cookies necessários para manter você conectado (veja a seção Cookies).</li>
        </LegalList>
        <p>
          O kullAi não foi feito para tratar dados sensíveis (como saúde, religião ou biometria). Evite enviá-los nos
          grupos vinculados.
        </p>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Para que usamos e com qual base legal",
    body: (
      <>
        <LegalList>
          <li>
            <strong>Criar e manter sua conta, autenticar você e enviar emails de confirmação, redefinição de senha e
            convite</strong>: execução do contrato com você (art. 7º, V, da LGPD).
          </li>
          <li>
            <strong>Ler as mensagens do grupo vinculado e transformá-las em registros da obra</strong>: execução do
            contrato com o responsável pela obra. Para os participantes do grupo que não têm conta, o tratamento se
            apoia no legítimo interesse do responsável pela obra em organizar a obra (art. 7º, IX), limitado ao
            conteúdo da obra.
          </li>
          <li>
            <strong>Guardar registros de acesso e proteger o serviço contra abuso e fraude</strong>: cumprimento de
            obrigação legal (art. 15 do Marco Civil da Internet) e legítimo interesse.
          </li>
          <li>
            <strong>Atender pedidos de titulares, autoridades e processos judiciais</strong>: cumprimento de obrigação
            legal e exercício regular de direitos (art. 7º, II e VI).
          </li>
        </LegalList>
        <p>
          Não vendemos dados pessoais, não usamos seus dados para publicidade e não usamos o conteúdo das suas obras
          para treinar modelos de inteligência artificial.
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
          A leitura das mensagens é feita por um modelo de inteligência artificial (Gemini, do Google), contratado em
          modalidade em que o Google não usa o conteúdo enviado para melhorar seus produtos. O modelo classifica a
          mensagem, transcreve áudios, lê fotos e documentos e sugere os dados do registro.
        </p>
        <p>
          A IA pode errar. Por padrão, todo registro passa pela Triagem, onde alguém da obra confere o que a IA
          entendeu antes de registrar. O responsável pela obra pode escolher aprovar alguns tipos automaticamente; mesmo
          assim, qualquer registro pode ser corrigido ou descartado depois. Nenhuma decisão sobre pessoas é tomada de
          forma automatizada.
        </p>
      </>
    ),
  },
  {
    id: "compartilhamento",
    title: "Com quem compartilhamos",
    body: (
      <>
        <p>Compartilhamos dados apenas com quem precisa deles para o kullAi funcionar:</p>
        <LegalList>
          <li>
            <strong>Membros da mesma obra</strong>: veem os registros, documentos e mensagens de origem daquela obra.
            Cada obra só é visível para os membros dela.
          </li>
          <li>
            <strong>Hospedagem, banco de dados e autenticação</strong>: Vercel e Supabase.
          </li>
          <li>
            <strong>Inteligência artificial</strong>: Google (Gemini API).
          </li>
          <li>
            <strong>Conexão com o WhatsApp</strong>: o serviço que recebe as mensagens do número do kullAi nos grupos.
          </li>
          <li>
            <strong>Login com Google</strong>: o Google, quando você escolhe essa forma de entrar.
          </li>
          <li>
            <strong>Autoridades</strong>: quando a lei ou uma ordem judicial exigir.
          </li>
        </LegalList>
        <p>
          Esses fornecedores tratam os dados por nossa conta, só para prestar o serviço contratado, e seguem obrigações
          de confidencialidade e segurança.
        </p>
      </>
    ),
  },
  {
    id: "transferencia-internacional",
    title: "Transferência internacional",
    body: (
      <p>
        Alguns dos fornecedores acima guardam ou processam dados em servidores fora do Brasil, principalmente nos
        Estados Unidos. Essas transferências seguem o art. 33 da LGPD e a regulamentação da Autoridade Nacional de
        Proteção de Dados, com cláusulas contratuais que garantem proteção equivalente à da lei brasileira. Você pode
        pedir mais informações pelo email do encarregado.
      </p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <>
        <p>Usamos apenas cookies necessários para o serviço funcionar:</p>
        <LegalList>
          <li>Sessão: mantém você conectado com segurança.</li>
          <li>Última obra aberta: leva você direto para ela quando abre o app.</li>
          <li>Login com Google: guarda, por poucos minutos, o estado da entrada com o Google.</li>
        </LegalList>
        <p>Não usamos cookies de publicidade nem de análise de terceiros.</p>
      </>
    ),
  },
  {
    id: "retencao",
    title: "Por quanto tempo guardamos",
    body: (
      <LegalList>
        <li>Dados da conta: enquanto a conta existir.</li>
        <li>
          Dados de uma obra, incluindo registros e documentos vindos do grupo: enquanto a obra existir, inclusive
          arquivada, ou até o responsável pedir a exclusão.
        </li>
        <li>
          Depois de um pedido de exclusão, apagamos os dados em até 30 dias, menos o que a lei manda guardar: os
          registros de acesso ficam 6 meses (Marco Civil da Internet), e dados necessários para cumprir obrigações
          legais ou defender direitos ficam pelo prazo dessas obrigações.
        </li>
        <li>Mensagens que a IA considera fora do assunto da obra não são guardadas.</li>
      </LegalList>
    ),
  },
  {
    id: "seguranca",
    title: "Segurança",
    body: (
      <>
        <p>
          Usamos conexão cifrada (HTTPS), controle de acesso por obra no banco de dados, chaves de serviço guardadas
          apenas no servidor e autenticação na entrada de mensagens do WhatsApp. O kullAi nunca responde nem envia
          mensagens nos grupos.
        </p>
        <p>
          Nenhum sistema é totalmente imune a falhas. Se houver um incidente de segurança que possa causar risco ou dano
          relevante a você, avisaremos você e a Autoridade Nacional de Proteção de Dados, como manda o art. 48 da LGPD.
        </p>
      </>
    ),
  },
  {
    id: "direitos",
    title: "Seus direitos",
    body: (
      <>
        <p>Pelo art. 18 da LGPD, você pode pedir, a qualquer momento:</p>
        <LegalList>
          <li>confirmação de que tratamos seus dados e acesso a eles;</li>
          <li>correção de dados incompletos, inexatos ou desatualizados;</li>
          <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade com a lei;</li>
          <li>portabilidade dos dados a outro fornecedor;</li>
          <li>eliminação dos dados tratados com base no seu consentimento;</li>
          <li>informação sobre com quem compartilhamos seus dados;</li>
          <li>oposição a um tratamento feito com base no legítimo interesse;</li>
          <li>revisão de decisões tomadas apenas com base em tratamento automatizado.</li>
        </LegalList>
        <p>
          Envie o pedido para <LegalLink href={mailto}>{privacyEmail}</LegalLink> a partir do email da sua conta.
          Respondemos em até 15 dias. Se o pedido for sobre dados de uma obra da qual você não é responsável,
          avisaremos o responsável e ajudaremos a atender o pedido.
        </p>
        <p>
          Você também pode reclamar à Autoridade Nacional de Proteção de Dados em{" "}
          <LegalLink href="https://www.gov.br/anpd">gov.br/anpd</LegalLink>.
        </p>
      </>
    ),
  },
  {
    id: "participantes",
    title: "Se você está num grupo vinculado",
    body: (
      <>
        <p>
          Se você participa de um grupo de WhatsApp em que o número do kullAi foi adicionado, as mensagens que você
          envia no grupo podem virar registros da obra (por exemplo, um gasto informado por você aparece com o seu
          nome). Pedimos a quem vincula o grupo que avise os participantes.
        </p>
        <p>
          Você pode pedir ao responsável pela obra, ou diretamente a nós pelo{" "}
          <LegalLink href={mailto}>{privacyEmail}</LegalLink>, para ver, corrigir ou apagar o que veio das suas
          mensagens. Informe o nome da obra ou do grupo e o número de telefone que você usa no WhatsApp.
        </p>
      </>
    ),
  },
  {
    id: "menores",
    title: "Crianças e adolescentes",
    body: <p>O kullAi é destinado a maiores de 18 anos e não trata, de forma intencional, dados de menores de idade.</p>,
  },
  {
    id: "mudancas",
    title: "Mudanças nesta política",
    body: (
      <p>
        Podemos atualizar esta política quando o serviço mudar ou a lei exigir. A data no topo mostra a versão em
        vigor. Mudanças relevantes serão avisadas por email ou no app antes de valerem.
      </p>
    ),
  },
  {
    id: "contato",
    title: "Contato",
    body: (
      <p>
        Dúvidas sobre privacidade ou pedidos sobre seus dados: <LegalLink href={mailto}>{privacyEmail}</LegalLink>.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Política de privacidade"
      updatedAt={LEGAL_UPDATED_AT}
      sections={SECTIONS}
      related={{ href: "/termos", label: "Termos de uso" }}
      summary={
        <>
          <p>
            O kullAi lê as mensagens do grupo de WhatsApp que você vincula a uma obra e guarda só o que vira registro
            dela: gastos, pendências, diário, listas de materiais e documentos.
          </p>
          <p>
            Não vendemos dados, não usamos seus dados para publicidade e não treinamos IA com o conteúdo das suas obras.
            Você pode pedir acesso, correção ou exclusão pelo{" "}
            <LegalLink href={mailto}>{privacyEmail}</LegalLink>
            .
          </p>
        </>
      }
    />
  );
}
