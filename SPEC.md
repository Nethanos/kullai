# SPEC.md — Governança & Auditoria de Reformas (MVP)

## 1. OBJETIVO DO SISTEMA
Construir um sistema de auditoria passiva para reformas residenciais composto por dois subsistemas acoplados via PostgreSQL (Supabase):
1. **Ingestão Multimodal (Webhook):** Consome eventos do WhatsApp (Evolution API), processa texto, áudio (`.ogg`), imagens e PDFs via Gemini 2.5 Flash com Structured Outputs e persiste eventos acionáveis em fila de revisão.
2. **Interface de Auditoria (PWA Mobile-First):** Aplicação Next.js para triagem humana (*Human-in-the-loop*), monitoramento de gargalos críticos e consolidação financeira.

---

## 2. STACK E CONTRATOS TÉCNICOS
- **Runtime/Framework:** Next.js 15+ (App Router), TypeScript (`strict: true`), Tailwind CSS, Lucide React.
- **Validação & Tipagem:** `zod` para validação de payloads externos (webhooks) e variáveis de ambiente (`src/env.ts`).
- **Persistência:** `@supabase/supabase-js` (PostgreSQL).
- **IA Multimodal:** `@google/genai` (modelo `gemini-2.5-flash` com `responseSchema`).
- **Integração WhatsApp:** Evolution API v2 (`messages.upsert`).

---

## 3. RESTRIÇÕES DE ENGENHARIA (INVARIANTS)
- **Zero `any` / Zero `as` inseguro:** Todos os payloads de entrada e saídas da IA devem ser tipados e validados.
- **Idempotência obrigatória:** O webhook deve usar `whatsapp_message_id` como chave única (`ON CONFLICT DO NOTHING`) para evitar duplicidade em retentativas da Evolution API.
- **Regra de Silêncio:** O sistema é estritamente passivo no WhatsApp. Nunca enviar mensagens de volta ao grupo. Mensagens classificadas como `ignorar` devem ser descartadas sem persistência.
- **Completude:** Não gerar placeholders, comentários `// TODO`, código truncado ou dados mockados na UI.
- **Segurança:** Credenciais de serviço (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) jamais devem vazar para o bundle client-side.

---

## 4. SCHEMA DE BANCO DE DADOS (`supabase/migrations/001_init.sql`)
```sql
CREATE TABLE IF NOT EXISTS eventos_obra (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  whatsapp_message_id TEXT UNIQUE NOT NULL,
  remetente TEXT NOT NULL,
  tipo_midia TEXT NOT NULL CHECK (tipo_midia IN ('texto', 'audio', 'imagem', 'documento')),
  tipo_evento TEXT NOT NULL CHECK (tipo_evento IN ('pendencia', 'gasto', 'diario', 'ignorar')),
  status TEXT DEFAULT 'pendente_revisao' NOT NULL CHECK (status IN ('pendente_revisao', 'aprovado', 'descartado')),
  concluido BOOLEAN DEFAULT false NOT NULL,
  dados_extraidos JSONB NOT NULL,
  texto_original_ou_transcricao TEXT NOT NULL
);

CREATE INDEX idx_eventos_obra_status ON eventos_obra(status);
CREATE INDEX idx_eventos_obra_tipo ON eventos_obra(tipo_evento);
```

---

## 5. ESPECIFICAÇÃO DO PIPELINE DE INGESTÃO

### 5.1. Endpoint: `POST /api/webhook/whatsapp`
1. Validar schema do payload da Evolution API via Zod. Retornar `200 OK` imediatamente para eventos irrelevantes (`event !== 'messages.upsert'`, `remoteJid !== env.WHATSAPP_GROUP_JID` ou `fromMe === true`).
2. Extrair conteúdo:
   - Texto: `conversation` ou `extendedTextMessage.text`.
   - Mídia (`audioMessage`, `imageMessage`, `documentMessage`): requisitar base64 via `POST ${EVOLUTION_API_URL}/chat/getBase64FromMediaMessage/${EVOLUTION_INSTANCE}` e anexar como `inlineData` preservando o `mimetype` original.
3. Invocar `gemini-2.5-flash` (`temperature: 0.1`) injetando `new Date().toISOString()` na `systemInstruction` para resolução determinística de datas relativas.
4. Aplicar `responseSchema` estrito:
   - `tipo_evento`: `'pendencia' | 'gasto' | 'diario' | 'ignorar'`
   - `transcricao_ou_resumo`: `string`
   - `pendencia`: `{ titulo: string, responsavel: string, prazo_data: string | null, trava_etapa: boolean, etapa_afetada: string | null } | null`
   - `gasto`: `{ descricao: string, valor_total: number, categoria: 'material' | 'mao_de_obra' | 'taxa_frete' | 'outros', fornecedor_ou_recebedor: string | null, data_pagamento: string | null } | null`
   - `diario`: `{ ambiente: string, avanco_realizado: string, equipe_presente: string | null } | null`
5. Se `tipo_evento === 'ignorar'`, encerrar com `{ status: 'filtered' }`. Caso contrário, inserir em `eventos_obra` com `status = 'pendente_revisao'`.

### 5.2. Endpoint de Harness Local: `POST /api/harness/simulate`
Criar uma rota protegida (apenas `NODE_ENV === 'development'`) que aceita `FormData` (texto + arquivo opcional de áudio/imagem/PDF) e executa exatamente a mesma função core de extração e persistência do webhook, permitindo validar o pipeline sem dependência da Evolution API.

---

## 6. ESPECIFICAÇÃO DA INTERFACE (PWA MOBILE-FIRST)
Configurar `manifest.json` e layout mobile-first (`max-w-md mx-auto`) com navegação inferior fixa de 3 rotas/abas usando Server Actions para mutações e `revalidatePath`:

1. **`/` (Triagem / Inbox):**
   - Lista registros com `status = 'pendente_revisao'` ordenados por `created_at DESC`.
   - Permite edição inline rápida dos campos críticos de `dados_extraidos` (valor, título, prazo) antes da confirmação.
   - Ações: **Aprovar** (`status = 'aprovado'`) e **Descartar** (`status = 'descartado'`).
2. **`/gargalos` (Bloqueios & Prazos):**
   - Lista registros com `status = 'aprovado'` e `tipo_evento = 'pendencia'`.
   - Priorizar no topo itens com `trava_etapa === true` (destaque visual de alerta) e ordenar por `prazo_data ASC`.
   - Checkbox para alternar `concluido` (`true`/`false`).
3. **`/financeiro` (Custos & Diário):**
   - Cabeçalho com totalizadores calculados em tempo real a partir dos gastos aprovados (Total Geral, Material, Mão de Obra).
   - Feed cronológico unificado exibindo gastos aprovados e registros de `diario` com badge de ambiente.

---

## 7. CRITÉRIOS DE ACEITE E VERIFICAÇÃO (DEFINITION OF DONE)
O agente deve executar os seguintes passos antes de finalizar a tarefa:
1. Criar `.env.example` com todas as chaves exigidas por `src/env.ts`.
2. Compartilhar a lógica de extração entre `/api/webhook/whatsapp` e `/api/harness/simulate` (zero duplicação de código).
3. Executar `npm run typecheck` (ou `npx tsc --noEmit`) e `npm run build` garantindo **0 erros**.
4. Criar um script de teste automatizado (`scripts/test-extraction.ts`) que valida o schema de saída da IA com pelo menos 3 casos (ruído, gargalo com data relativa e gasto) e reportar o resultado da execução.
