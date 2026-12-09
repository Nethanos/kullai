# kullAi

Auditoria passiva de reforma residencial ([kullai.com.br](https://kullai.com.br)). Lê os grupos de WhatsApp das obras (Evolution API), classifica cada mensagem com IA (texto, áudio, foto, PDF, Word e planilha; Gemini por padrão, modelo configurável) e coloca pendências, gastos, diário e listas de materiais numa fila de revisão, com aprovação automática opcional por tipo. A PWA mobile-first serve para aprovar, acompanhar gargalos, comparar materiais previstos e comprados, consolidar custos e guardar notas e documentos de cada obra.

Especificação do MVP: [`SPEC.md`](./SPEC.md).

## Stack

Next.js 16 (App Router, Cache Components, `proxy.ts`), TypeScript strict, Tailwind CSS 4, Zod 4, Supabase (Postgres + Auth via `@supabase/ssr`), `@google/genai`, Lucide. Hospedagem prevista: Vercel Hobby + Supabase Free.

## Modelo de dados e acesso

- Cadastro aberto com email e senha (Supabase Auth). Cada pessoa vê só as obras de que é membro.
- `projects`: nome, endereço, orçamento previsto, datas de início e entrega, status `active`/`archived`, grupo do WhatsApp vinculado.
- `project_members`: quem cria a obra é `owner`; o dono gera links de convite (uso único, 7 dias) e os convidados entram como `member`.
- `project_events`: cada evento pertence a uma obra (`project_id`). Tipos: pendência, gasto, diário e `materials_list` (proposta de lista vinda de planilha). Uma mensagem pode gerar vários eventos (ex.: áudio com um gasto e uma pendência), numerados por `parte`.
- `materials`: lista de materiais prevista da obra (item, unidade, quantidade, unitário, total, comprado). `expense_materials` liga gastos aprovados aos itens que eles compraram.
- `ai_usage`: uma linha por chamada à IA (tokens informados pela própria API, por modalidade, tempo e se a resposta foi aceita), ligada à obra e à mensagem, inclusive mensagens ignoradas. `ai_model_prices` guarda o preço por modelo e data; a view `ai_usage_costs` calcula o custo. `project_events.ai_extracted_data` congela o que a IA extraiu, para comparar com o que a Triagem aprovou. Só o servidor lê e escreve.
- O isolamento é feito por **RLS no Postgres**: a interface usa a anon key com a sessão do usuário; a service role só é usada pela ingestão. Privilégios de coluna limitam o que o usuário pode alterar (ex.: só `status`, `concluido` e `extracted_data` em eventos; nunca o grupo vinculado).

Migrações em `supabase/migrations/` (`001_init.sql`, `002_multi_project.sql`, `003_materials.sql`, `004_events_per_message.sql`, `005_auto_approval.sql`, `006_documents.sql`, `007_ai_usage.sql`).

## Setup local

Requer Docker e Node 22 (`.nvmrc`). O CLI do Supabase vem fixo nas devDependencies (`npx supabase` usa essa versão). O SheetJS vem do CDN oficial (a versão do registro npm está desatualizada); `npm install` já resolve pelo `package.json`.

```bash
npm install
# Sobe Postgres, Auth e Mailpit locais e aplica as migrações.
# Os serviços excluídos não são usados e pesam em máquinas com pouca RAM no Docker.
npx supabase start -x logflare,vector,realtime,imgproxy,edge-runtime,supavisor
cp .env.example .env.local   # preencha SUPABASE_URL / ANON / SERVICE_ROLE com `npx supabase status`
npm run seed:local           # opcional: conta demo@obraplus.local / obraplus123 com 2 obras
npm run dev
```

Emails de confirmação de cadastro e de recuperação de senha caem no Mailpit: `http://127.0.0.1:54324`.

Depois de alterar migrações: `npx supabase db reset` e `npm run db:types`.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção (não exige variáveis de ambiente) |
| `npm run typecheck` | Gera tipos de rota do Next e roda `tsc --noEmit` |
| `npm run lint` | ESLint, incluindo as regras "zero `any`" e "zero `as`" |
| `npm test` | Testes unitários: contrato da IA, planilhas, Word, diff da lista, webhook, documentos. Não chama o Gemini |
| `npm run test:live` | Mesmos testes + casos com o Gemini real (~7 chamadas pagas; exige `GEMINI_API_KEY`). Rode só ao mexer em prompt, schema ou modelo |
| `npm run test:billing` | Regras de cobrança da migração 008 (teste grátis, limite de obras no ciclo, só leitura, RLS da conta) num Postgres em memória (PGlite). Não precisa de Docker |
| `npm run stripe:setup` | Cria ou atualiza no Stripe os produtos, preços e o portal do cliente; com `-- --webhook <url>` cria o endpoint do webhook. Lê `STRIPE_SECRET_KEY` do `.env.local` |
| `npm test` | Testes unitários: contrato da IA, adaptadores dos provedores, planilhas, Word, diff da lista, webhook, documentos. Não chama a IA |
| `npm run test:rls` | Isolamento entre clientes no banco local (RLS, privilégios, convites, código de vínculo, bucket de documentos). Roda em transação com `ROLLBACK` |
| `npm run ai:compare` | Compara modelos (Gemini, OpenAI, Claude, DeepInfra, Groq, Mistral) num conjunto de mensagens com resposta conhecida: acerto, custo por mensagem e tempo. Pago; ver `scripts/eval/README.md` |
| `npm run ai:costs` | Relatório de custo e qualidade da IA: custo por obra, por operação e mídia (média, p50, p95), tokens por modelo e quanto a Triagem corrige. Variáveis `-- -v days=30 -v usd_brl=5.69`; `DATABASE_URL` aponta para outro banco (só leitura) |
| `npm run check` | Lint + tipos + testes unitários + regras de cobrança (o mesmo que o CI roda antes do build) |
| `npm run seed:local` | Conta e obras de demonstração (recusa rodar fora do localhost) |
| `npm run db:types` | Regenera `src/lib/db/database.types.ts` a partir do banco local |

## CI (GitHub Actions)

`.github/workflows/ci.yml` roda em todo push para `main` e em todo pull request, sem segredos:

- **app**: `npm ci`, lint, tipos, testes unitários (sem chamar a IA) e `npm run build`.
- **banco**: Postgres do Supabase com todas as migrações aplicadas do zero, `test:rls` e conferência de que `database.types.ts` está em dia com as migrações (se falhar: `npm run db:types` e versione o arquivo).

Dependabot (`.github/dependabot.yml`) abre PRs semanais de dependências npm (minor/patch agrupados) e mensais das actions. O SheetJS vem do CDN e é atualizado à mão.

## Pipeline de ingestão

```
Evolution API ──POST /api/webhook/whatsapp?token=…──▶ parseMessagesUpsert (grupo @g.us, !fromMe, messages.upsert)
                                                        │
                                                        ▼
                                                   resolveObra(grupo, texto)
                                                        │  grupo de obra ativa → segue
                                                        │  grupo sem obra + código OBRA-XXXXXX válido → vincula e para
                                                        │  obra arquivada / grupo desconhecido → ignora
                                                        ▼
Harness local ──POST /api/harness/simulate (dev)──────▶ processIncomingMessage  ◀── core compartilhado
                                                        │  1. idempotência (whatsapp_message_id)
                                                        │  2. mídia → base64 (inlineData, mimetype original)
                                                        │  3. modelo de AI_MODEL (padrão Gemini) + schema de saída + validação Zod
                                                        │  4. um evento por assunto; nenhum → descartado sem persistir
                                                        │  5. INSERT único … ON CONFLICT (mensagem, parte) DO NOTHING
                                                        ▼  6. aprovação automática dos tipos marcados na obra
                                                   eventos_obra (obra_id)
```

- O sistema nunca envia mensagens no WhatsApp: o único endpoint da Evolution usado é `getBase64FromMediaMessage`.
- Respostas do webhook: `200` para eventos ignorados, filtrados, vinculados, duplicados ou inseridos; `401` sem token válido; `500` em falha de processamento (a Evolution re-tenta e a idempotência evita duplicidade).
- Documentos: PDF vai ao classificador; Word (.docx) é convertido em texto no servidor e vai ao classificador; planilhas (.xlsx, .xls, .ods, .csv) são convertidas em texto no servidor (SheetJS) e vão ao extrator de lista de materiais. Link público do Google Sheets numa mensagem também é lido. Mídias acima de 18 MB e planilhas acima de 10 MB / 2.000 linhas são recusadas.
- Gastos: a sugestão de itens da lista é uma etapa à parte, só para gastos de material (ou "outros"). Um filtro local escolhe até 30 itens não comprados com palavras em comum com a descrição; só havendo candidatos há uma chamada curta à IA (~150 tokens). A classificação não leva a lista.
- Modelos (`src/lib/ai`): a extração fala com uma interface neutra (`ModelClient`); cada provedor é um adaptador que só traduz a chamada (Gemini; OpenAI e compatíveis: DeepInfra, Groq, Mistral; Claude). O contrato de saída é escrito uma vez (`src/lib/extraction/schema.ts`) e convertido para o `responseSchema` do Gemini ou para JSON Schema estrito. `AI_MODEL=provedor:modelo[@esforço]` escolhe o modelo (padrão `gemini:<GEMINI_MODEL>`); para modelos que não ouvem áudio, `AI_TRANSCRIBER` (ex.: `groq:whisper-large-v3-turbo`) transcreve antes.
- Custo: cada chamada registra no log do servidor os tokens de entrada, saída e raciocínio (`[ai] …`) e grava em `ai_usage`. A data e a hora ficam no fim da instrução, para o início fixo poder vir do cache do provedor.
- Documentos: PDF, Word e planilhas recebidos são guardados sempre; fotos só quando geram evento (nota, comprovante); áudio e texto nunca. Ficam no bucket privado `documents` (`<project>/<message>.<ext>`, sobrescrito na retentativa) com registro em `documents`, ligado aos eventos pela mensagem. Arquivos importados no app também. Leitura por link temporário de 60 s, só para membros da obra.
- Aprovação automática (`projects.auto_approve_types`, por tipo, só o dono altera): logo depois do INSERT, os eventos desses tipos são aprovados como no botão Aprovar, com os dados da IA. Gasto liga os itens sugeridos; lista aplica todas as mudanças (comprados e ligados a gasto nunca saem). Se a aprovação falhar, o evento fica na Triagem. Vale também para listas importadas no app.

## Vincular o grupo de uma obra

Uma única instância da Evolution (o número do kullAi) participa de todos os grupos.

1. Crie a obra na interface. A tela de configurações mostra um código `OBRA-XXXXXX`.
2. Adicione o número do kullAi ao grupo da obra.
3. Alguém do grupo envia o código numa mensagem. O webhook vincula o grupo à obra; a mensagem do código não vira evento e ninguém recebe resposta.

Cada grupo pertence a uma obra. "Trocar de grupo" desvincula o atual e gera um código novo.

## Configurar o webhook na Evolution API

Na instância, configure o webhook com:

- URL: `https://<seu-deploy>/api/webhook/whatsapp?token=<WEBHOOK_SECRET>`
- Evento: `MESSAGES_UPSERT`
- "Webhook Base64" é opcional: se ligado, a mídia vem no próprio payload e o download é pulado.

## Harness local

Só responde com `NODE_ENV=development` (em produção devolve 404). Usa exatamente o mesmo pipeline do webhook, a partir do `processIncomingMessage`. `projectId` é obrigatório (copie da URL `/obras/<projectId>`).

```bash
OBRA=<obraId>
# texto
curl -F "obraId=$OBRA" -F 'text=Paguei R$ 380 no frete da cerâmica' localhost:3000/api/harness/simulate

# áudio, imagem ou PDF (+ legenda opcional)
curl -F "obraId=$OBRA" -F 'file=@audio.ogg;type=audio/ogg' localhost:3000/api/harness/simulate
curl -F "obraId=$OBRA" -F 'file=@nota.pdf;type=application/pdf' -F 'text=NF da elétrica' localhost:3000/api/harness/simulate

# idempotência: repita o mesmo messageId e o segundo retorna {"status":"duplicate"}
curl -F "obraId=$OBRA" -F 'text=Falta o rejunte do banheiro' -F 'messageId=teste-1' localhost:3000/api/harness/simulate
```

## Interface

- `/obras` Lista das obras com pendências a revisar, travas abertas, gasto contra orçamento e aviso de grupo não vinculado. Arquivadas ficam recolhidas.
- `/obras/[projectId]` Triagem: eventos em `pending_review`, mais recentes primeiro, com edição dos campos extraídos antes de aprovar ou descartar.
- `/obras/[projectId]/gargalos` Pendências aprovadas. Itens que travam outra etapa ficam no topo, depois por prazo. Checkbox marca como concluído.
- `/obras/[projectId]/materiais` Lista de materiais: previsto, comprados X de Y, pago nos itens ligados, filtro a comprar/comprados, importação por arquivo ou link do Google Sheets.
- Triagem de lista: mostra o que muda em relação à lista atual (novos, mudaram, saem, sem mudança); cada mudança pode ser desmarcada. Itens comprados ou ligados a gastos nunca saem da lista.
- Triagem de gasto: itens da lista sugeridos pela IA; o revisor remove ou liga outros. Ao aprovar, os itens viram comprados.
- `/obras/[projectId]/diario` Diário aprovado, por dia, com ambiente, avanço e equipe.
- `/obras/[projectId]/financeiro` Totais (geral, material, mão de obra), consumo do orçamento e gastos aprovados por dia.
- `/obras/[projectId]/documentos` Notas, comprovantes e documentos da obra, com o que cada um gerou (gasto, pendência, lista). Filtro notas e comprovantes / outros. Triagem e Financeiro têm link para o arquivo.
- `/obras/[projectId]/configuracoes` Dados da obra, vínculo do grupo, aprovação automática por tipo, pessoas com acesso e convites, arquivar/reativar.
- `/obras/assinatura` Teste grátis, plano, obras usadas no ciclo, assinar (Stripe Checkout) e gerenciar (portal do Stripe).
- O seletor no topo troca de obra; `/` abre a última obra visitada.

## Segurança

- `SUPABASE_SERVICE_ROLE_KEY` e as chaves de IA (`GEMINI_API_KEY` e as dos outros provedores) só são lidas em módulos de servidor (`server-only`); nenhuma variável é `NEXT_PUBLIC_`.
- Toda leitura e escrita da interface passa pela sessão do usuário e pelas policies de RLS (`npm run test:rls` cobre os casos de isolamento).
- Tokens de convite são guardados só como SHA-256; o link aparece uma vez para o dono.
- Webhook autenticado por segredo comparado em tempo constante.
- Webhook do Stripe validado pela assinatura (`STRIPE_WEBHOOK_SECRET`); só ele (service role) escreve as colunas de assinatura em `billing_accounts`, sempre a partir de uma leitura nova do Stripe.

## Deploy (Vercel + Supabase)

1. Crie o projeto no Supabase e aplique as migrações (`npx supabase link` + `npx supabase db push`, ou rode os SQLs no SQL Editor na ordem).
2. Em Authentication → URL Configuration: Site URL = URL do deploy; adicione `https://<seu-deploy>/**` em Redirect URLs.
3. **SMTP**: o envio de emails padrão do Supabase Free é limitado a poucos emails por hora. Antes de abrir o cadastro, configure um SMTP próprio (ex.: Resend, plano gratuito) em Authentication → SMTP Settings.
4. Na Vercel, importe o repositório e configure as variáveis do `.env.example` (`SITE_URL` = URL do deploy). As rotas de ingestão declaram `maxDuration = 60`.
5. Configure as assinaturas no Stripe (seção abaixo) e preencha as variáveis `STRIPE_*`.

## Assinaturas (Stripe)

Quem paga é o dono de cada obra; convidados não pagam. A regra fica no banco (`supabase/migrations/008_billing.sql`) e o Stripe é a fonte da verdade da assinatura.

| | Uma obra | Profissional |
| --- | --- | --- |
| Preço | R$ 49,00/mês | R$ 149,00/mês |
| Obras ativas no ciclo | 1 | 5 |

- **Teste grátis**: 14 dias a partir do cadastro, sem cartão, 1 obra (cada obra é um grupo alimentando a IA; com 1 obra, qualquer plano escolhido depois comporta o que a pessoa já tem). Fica só no app: nada é criado no Stripe até a pessoa assinar. Quem assina durante o teste mantém os dias restantes (a primeira cobrança é no fim do teste).
- **Obras no ciclo**: conta toda obra que ficou ativa em algum dia do ciclo. Arquivar não libera vaga até o próximo ciclo; reativar uma obra arquivada no mesmo ciclo não gasta vaga nova. Um gatilho no banco barra criar ou reativar acima do limite.
- **Só leitura**: sem teste e sem assinatura em dia (`past_due`, `unpaid`, cancelada) ou com mais obras ativas que o plano, as obras ficam só para leitura: as ações de servidor recusam edições e a ingestão ignora as mensagens do grupo antes de chamar a IA. Arquivar obras, ver a assinatura e pagar continuam liberados.
- **Pagamento**: só cartão de crédito, cobrado automaticamente. O Stripe não oferece Pix Automático para contas brasileiras (só Pix de pagamento único), e Pix avulso não renova assinatura sozinho. Upgrade vale na hora, com a diferença proporcional na próxima fatura; downgrade vale no fim do ciclo pago.

### Configurar

1. **Conta**: no Dashboard do Stripe, em Settings → Payment methods, deixe **Cartão** ativo. O Checkout pede só cartão (`allowed_payment_method_types: ["card"]`).
2. **Produtos, preços e portal**: com `STRIPE_SECRET_KEY` no `.env.local`, rode `npm run stripe:setup`. Ele cria os preços com as lookup keys `kullai_uma_obra_mensal` e `kullai_profissional_mensal`, configura o portal do cliente (troca de plano, forma de pagamento, faturas, cancelamento no fim do ciclo) e imprime `STRIPE_PORTAL_CONFIGURATION_ID`. Rode uma vez no sandbox e outra com a chave live.
3. **Webhook**:
   - Produção: `npm run stripe:setup -- --webhook https://<app>/api/webhook/stripe` cria o endpoint e imprime `STRIPE_WEBHOOK_SECRET`.
   - Local: `stripe listen --forward-to localhost:3000/api/webhook/stripe --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed,invoice.paid,invoice.payment_failed` e use o `whsec_` que ele mostra.
4. **E-mails do Stripe**: em Settings → Billing → Subscriptions and emails, ligue os e-mails de pagamento com falha e de cartão vencendo, e o envio de recibos.

### Testar no sandbox

- Cartão aprovado `4242 4242 4242 4242`; recusado `4000 0000 0000 0341` (salva, mas falha na cobrança).
- Para ver a renovação e a falha de pagamento sem esperar um mês, use os relógios de teste (Test clocks) do Stripe.

