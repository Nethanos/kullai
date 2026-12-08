-- Testes de isolamento multi-cliente (RLS + privilégios de coluna + RPCs).
--
--   npm run test:rls            (banco local do `supabase start`)
--
-- Roda tudo dentro de uma transação e faz ROLLBACK no final: não deixa dados.
-- Cada asserção que falha aborta com "FALHOU: ...".

\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
BEGIN;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE FUNCTION pg_temp.como(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;

CREATE FUNCTION pg_temp.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', msg; END IF;
  RAISE NOTICE 'ok: %', msg;
END $$;

-- Executa SQL como o usuário atual e retorna true se for bloqueado (erro de permissão/RLS).
CREATE FUNCTION pg_temp.bloqueado(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN insufficient_privilege OR check_violation OR raise_exception THEN
  RETURN true;
END $$;

GRANT EXECUTE ON FUNCTION pg_temp.ok(boolean, text), pg_temp.bloqueado(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Dados: A (dono da obra A), B (dono da obra B), C (convidado de A)
-- ---------------------------------------------------------------------------

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@teste.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@teste.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@teste.local');

SELECT pg_temp.ok((SELECT count(*) FROM public.profiles WHERE email IN ('a@teste.local', 'b@teste.local', 'c@teste.local')) = 3, 'trigger cria profiles');

-- A cria obra pela API (como authenticated)
SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.obras (nome, orcamento_previsto) VALUES ('Obra A', 100000);
SELECT pg_temp.ok((SELECT count(*) FROM public.obras) = 1, 'A vê a própria obra');
SELECT pg_temp.ok(
  (SELECT papel FROM public.obra_membros WHERE user_id = 'aaaaaaaa-0000-4000-8000-000000000001') = 'dono',
  'trigger torna o criador dono'
);
SELECT pg_temp.ok((SELECT codigo_vinculo FROM public.obras) ~ '^OBRA-[A-HJ-NP-Z2-9]{6}$', 'obra nasce com código de vínculo');
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO public.obras (nome, whatsapp_group_jid) VALUES ('X', 'grupo@g.us')$q$),
  'cliente não define whatsapp_group_jid ao criar'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$UPDATE public.obras SET whatsapp_group_jid = 'grupo-alheio@g.us'$q$),
  'dono não altera whatsapp_group_jid direto (só via código no grupo)'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO public.obras (nome, created_by) VALUES ('X', 'bbbbbbbb-0000-4000-8000-000000000002')$q$),
  'não cria obra em nome de outro usuário'
);
SELECT pg_temp.ok((SELECT aprovacao_automatica FROM public.obras) = '{}', 'obra nasce sem aprovação automática');
UPDATE public.obras SET aprovacao_automatica = '{gasto,diario}';
SELECT pg_temp.ok((SELECT aprovacao_automatica FROM public.obras) = '{gasto,diario}', 'dono liga aprovação automática');
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$UPDATE public.obras SET aprovacao_automatica = '{ignorar}'$q$),
  'aprovação automática só aceita tipos conhecidos'
);
UPDATE public.obras SET aprovacao_automatica = '{}';
RESET ROLE;

-- B cria a própria obra
SELECT pg_temp.como('bbbbbbbb-0000-4000-8000-000000000002');
INSERT INTO public.obras (nome) VALUES ('Obra B');
RESET ROLE;

-- Ids das obras para os testes (lidos como superuser).
CREATE TEMP TABLE t_obras AS
  SELECT id, nome FROM public.obras
  WHERE created_by IN ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');
GRANT SELECT ON t_obras TO authenticated;

-- Ingestão (service role / superuser): um evento em cada obra
INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
SELECT id, 'msg-' || nome, 'Fulano', 'texto', 'gasto',
       '{"descricao":"Cimento","valor_total":100,"categoria":"material","fornecedor_ou_recebedor":null,"data_pagamento":null}', 'x'
FROM t_obras;

-- Uma mensagem com dois assuntos vira duas partes; a retentativa (mesma mensagem e parte) não duplica.
INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, parte, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
SELECT id, 'msg-duas-partes', p, 'Fulano', 'audio', 'diario', '{"ambiente":"Sala","avanco_realizado":"x","equipe_presente":null}', 'x'
FROM t_obras, generate_series(0, 1) AS p WHERE nome = 'Obra A';
INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, parte, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
SELECT id, 'msg-duas-partes', p, 'Fulano', 'audio', 'diario', '{"ambiente":"Sala","avanco_realizado":"x","equipe_presente":null}', 'x'
FROM t_obras, generate_series(0, 1) AS p WHERE nome = 'Obra A'
ON CONFLICT (whatsapp_message_id, parte) DO NOTHING;
SELECT pg_temp.ok(
  (SELECT count(*) FROM public.eventos_obra WHERE whatsapp_message_id = 'msg-duas-partes') = 2,
  'mensagem com dois assuntos: duas partes, sem duplicar na retentativa'
);
DELETE FROM public.eventos_obra WHERE whatsapp_message_id = 'msg-duas-partes';

-- ---------------------------------------------------------------------------
-- Isolamento entre clientes
-- ---------------------------------------------------------------------------

SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok((SELECT count(*) FROM public.obras) = 1, 'A não vê a obra de B');
SELECT pg_temp.ok((SELECT count(*) FROM public.eventos_obra) = 1, 'A vê só eventos da própria obra');
SELECT pg_temp.ok((SELECT count(*) FROM public.profiles) = 1, 'A não vê perfis de quem não compartilha obra');
UPDATE public.eventos_obra SET status = 'aprovado' WHERE obra_id = (SELECT id FROM t_obras WHERE nome = 'Obra B');
UPDATE public.obras SET nome = 'invadida' WHERE id = (SELECT id FROM t_obras WHERE nome = 'Obra B');
RESET ROLE;
SELECT pg_temp.ok((SELECT status FROM public.eventos_obra WHERE whatsapp_message_id = 'msg-Obra B') = 'pendente_revisao', 'A não altera evento de B');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.obras WHERE nome = 'Obra B'), 'A não altera obra de B');

SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
    SELECT id, 'forjado', 'x', 'texto', 'diario', '{}', 'x' FROM public.obras LIMIT 1$q$),
  'usuário não insere eventos (só a ingestão)'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$UPDATE public.eventos_obra SET obra_id = obra_id, remetente = 'forjado'$q$),
  'usuário só altera status/concluido/dados_extraidos'
);
UPDATE public.eventos_obra SET status = 'aprovado';
SELECT pg_temp.ok((SELECT status FROM public.eventos_obra) = 'aprovado', 'membro aprova evento da própria obra');
SELECT pg_temp.ok(
  pg_temp.bloqueado(format('SELECT public.regenerar_codigo_vinculo(%L)', (SELECT id FROM t_obras WHERE nome = 'Obra B'))),
  'A não regenera código da obra de B'
);
SELECT pg_temp.ok(
  public.regenerar_codigo_vinculo((SELECT id FROM t_obras WHERE nome = 'Obra A')) ~ '^OBRA-',
  'dono regenera código da própria obra'
);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Convites
-- ---------------------------------------------------------------------------

SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.obra_convites (obra_id, token_hash)
  SELECT id, encode(sha256(convert_to('token-valido', 'UTF8')), 'hex') FROM public.obras WHERE nome = 'Obra A';
RESET ROLE;
INSERT INTO public.obra_convites (obra_id, token_hash, expires_at, created_by)
  SELECT id, encode(sha256(convert_to('token-expirado', 'UTF8')), 'hex'), now() - interval '1 day', 'aaaaaaaa-0000-4000-8000-000000000001'
  FROM public.obras WHERE nome = 'Obra A';

SELECT pg_temp.como('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok((SELECT count(*) FROM public.obra_convites) = 0, 'B não vê convites da obra de A');
INSERT INTO public.obra_convites (obra_id, token_hash) SELECT id, repeat('b', 64) FROM public.obras;
SELECT pg_temp.ok((SELECT count(*) FROM public.obra_convites) = 1, 'B cria convite da própria obra');
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.obra_convites (obra_id, token_hash) VALUES (%L, repeat('c', 64))$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra A')
  )),
  'B não cria convite para a obra de A'
);
RESET ROLE;

SELECT pg_temp.como('cccccccc-0000-4000-8000-000000000003');
SELECT pg_temp.ok(pg_temp.bloqueado($q$SELECT public.aceitar_convite('token-expirado')$q$), 'convite expirado é recusado');
SELECT pg_temp.ok(pg_temp.bloqueado($q$SELECT public.aceitar_convite('token-inexistente')$q$), 'convite inválido é recusado');
SELECT pg_temp.ok((SELECT count(*) FROM public.obras) = 0, 'C não vê obras antes de aceitar');
SELECT public.aceitar_convite('token-valido');
SELECT pg_temp.ok((SELECT count(*) FROM public.obras WHERE nome = 'Obra A') = 1, 'C vê a obra de A depois de aceitar');
SELECT pg_temp.ok((SELECT count(*) FROM public.eventos_obra) = 1, 'C vê eventos da obra de A');
SELECT pg_temp.ok((SELECT count(*) FROM public.profiles) = 2, 'C vê perfil do dono (obra em comum)');
UPDATE public.obras SET nome = 'editada por membro';
UPDATE public.obras SET aprovacao_automatica = '{lista_materiais}';
SELECT pg_temp.ok(
  (SELECT aprovacao_automatica FROM public.obras WHERE nome = 'Obra A') = '{}',
  'membro não liga aprovação automática'
);
SELECT pg_temp.ok((SELECT count(*) FROM public.obras WHERE nome = 'editada por membro') = 0, 'membro não edita dados da obra');
DELETE FROM public.obra_membros WHERE papel = 'dono';
SELECT pg_temp.ok((SELECT count(*) FROM public.obra_membros WHERE papel = 'dono') = 1, 'membro não remove o dono');
RESET ROLE;

SELECT pg_temp.como('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok(pg_temp.bloqueado($q$SELECT public.aceitar_convite('token-valido')$q$), 'convite de uso único não serve para outra pessoa');
RESET ROLE;

-- Dono remove o convidado
SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
DELETE FROM public.obra_membros WHERE user_id = 'cccccccc-0000-4000-8000-000000000003';
RESET ROLE;
SELECT pg_temp.como('cccccccc-0000-4000-8000-000000000003');
SELECT pg_temp.ok((SELECT count(*) FROM public.obras) = 0, 'C perde acesso ao ser removido');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Lista de materiais
-- ---------------------------------------------------------------------------

-- Proposta de lista criada pelo app (upload) e gasto pendente vindo da ingestão.
-- Mesmo formato do `insertEventos`: status e parte explícitos, ON CONFLICT DO NOTHING.
SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, parte, remetente, tipo_midia, tipo_evento, status, dados_extraidos, texto_original_ou_transcricao)
  SELECT id, 'app:lista-1', 0, 'A', 'documento', 'lista_materiais', 'pendente_revisao', '{"titulo":"x","itens":[]}', 'x' FROM t_obras WHERE nome = 'Obra A'
  ON CONFLICT (whatsapp_message_id, parte) DO NOTHING;
SELECT pg_temp.ok((SELECT count(*) FROM public.eventos_obra WHERE whatsapp_message_id = 'app:lista-1') = 1, 'membro importa lista pelo app');
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, status, dados_extraidos, texto_original_ou_transcricao)
       VALUES (%L, 'app:lista-aprovada', 'A', 'documento', 'lista_materiais', 'aprovado', '{}', 'x')$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra A')
  )),
  'app não cria lista já aprovada'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
       VALUES (%L, '3EB0FAKE', 'A', 'documento', 'lista_materiais', '{}', 'x')$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra A')
  )),
  'app não usa id de mensagem do WhatsApp'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
       VALUES (%L, 'app:gasto', 'A', 'texto', 'gasto', '{}', 'x')$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra A')
  )),
  'app não cria gasto direto'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
       VALUES (%L, 'app:lista-b', 'A', 'documento', 'lista_materiais', '{}', 'x')$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra B')
  )),
  'não importa lista em obra alheia'
);

SELECT public.aplicar_lista_materiais(
  (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'app:lista-1'),
  '[{"chave":"|cimento|sc","grupo":null,"descricao":"Cimento","unidade":"sc","quantidade":10,"preco_unitario":30,"valor_previsto":300,"fornecedor":null},
    {"chave":"|areia|m³","grupo":null,"descricao":"Areia","unidade":"m³","quantidade":2,"preco_unitario":150,"valor_previsto":300,"fornecedor":null}]',
  '[]',
  '{}'
);
SELECT pg_temp.ok((SELECT count(*) FROM public.materiais) = 2, 'aplicar lista cria itens');
SELECT pg_temp.ok(
  (SELECT status FROM public.eventos_obra WHERE whatsapp_message_id = 'app:lista-1') = 'aprovado',
  'aplicar lista aprova a proposta'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado(format('SELECT public.aplicar_lista_materiais(%L, ''[]'', ''[]'', ''{}'')',
    (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'app:lista-1'))),
  'proposta não é aplicada duas vezes'
);
RESET ROLE;

CREATE TEMP TABLE t_mat AS SELECT id, descricao, obra_id FROM public.materiais;
GRANT SELECT ON t_mat TO authenticated;
INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
SELECT id, 'gasto-' || nome, 'Fulano', 'texto', 'gasto',
       '{"descricao":"Cimento","valor_total":290,"categoria":"material","fornecedor_ou_recebedor":null,"data_pagamento":null}', 'x'
FROM t_obras;

SELECT pg_temp.como('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok((SELECT count(*) FROM public.materiais) = 0, 'B não vê materiais da obra de A');
UPDATE public.materiais SET comprado = true;
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    $q$INSERT INTO public.materiais (obra_id, chave, descricao) VALUES (%L, 'x', 'Invasor')$q$,
    (SELECT id FROM t_obras WHERE nome = 'Obra A')
  )),
  'B não cria material na obra de A'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado(format(
    'INSERT INTO public.gasto_materiais (evento_id, material_id) VALUES (%L, %L)',
    (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'gasto-Obra B'),
    (SELECT id FROM t_mat WHERE descricao = 'Cimento')
  )),
  'gasto de uma obra não liga item de outra'
);
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) FROM public.materiais WHERE comprado AND obra_id IN (SELECT id FROM t_obras)) = 0, 'B não marca item de A como comprado');

SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
SELECT public.aprovar_gasto(
  (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'gasto-Obra A'),
  '{"descricao":"Cimento","valor_total":290,"categoria":"material","fornecedor_ou_recebedor":null,"data_pagamento":null,"itens_sugeridos":[]}',
  ARRAY[(SELECT id FROM t_mat WHERE descricao = 'Cimento')]
);
SELECT pg_temp.ok((SELECT count(*) FROM public.gasto_materiais) = 1, 'aprovar gasto liga o item');
SELECT pg_temp.ok((SELECT comprado FROM public.materiais WHERE descricao = 'Cimento'), 'item ligado vira comprado');
SELECT pg_temp.ok(
  pg_temp.bloqueado(format('SELECT public.aprovar_gasto(%L, ''{}'', ''{}'')',
    (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'gasto-Obra B'))),
  'A não aprova gasto da obra de B'
);

INSERT INTO public.eventos_obra (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, dados_extraidos, texto_original_ou_transcricao)
  SELECT id, 'app:lista-2', 'A', 'documento', 'lista_materiais', '{"titulo":"x","itens":[]}', 'x' FROM t_obras WHERE nome = 'Obra A';
SELECT public.aplicar_lista_materiais(
  (SELECT id FROM public.eventos_obra WHERE whatsapp_message_id = 'app:lista-2'),
  '[]', '[]', (SELECT array_agg(id) FROM t_mat)
);
SELECT pg_temp.ok(
  (SELECT array_agg(descricao) FROM public.materiais) = ARRAY['Cimento'],
  'nova versão remove pendente e preserva comprado'
);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Documentos (tabela + bucket privado)
-- ---------------------------------------------------------------------------

-- Ingestão (service role / superuser): um documento e o arquivo em cada obra.
INSERT INTO public.documentos (obra_id, whatsapp_message_id, remetente, tipo_midia, nome_arquivo, mime_type, tamanho_bytes, storage_path)
SELECT id, 'doc-' || nome, 'Fulano', 'documento', 'nf.pdf', 'application/pdf', 1000, id || '/doc.pdf' FROM t_obras;
INSERT INTO storage.objects (bucket_id, name) SELECT 'documentos', id || '/doc.pdf' FROM t_obras;
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO public.documentos (obra_id, whatsapp_message_id, remetente, tipo_midia, mime_type, tamanho_bytes, storage_path)
    SELECT id, 'doc-x', 'F', 'documento', 'application/pdf', 1, (SELECT id FROM t_obras WHERE nome = 'Obra B') || '/x.pdf' FROM t_obras WHERE nome = 'Obra A'$q$),
  'documento não aponta para arquivo de outra obra'
);

SELECT pg_temp.como('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok((SELECT count(*) FROM public.documentos) = 1, 'A vê só os documentos da própria obra');
SELECT pg_temp.ok((SELECT count(*) FROM storage.objects WHERE bucket_id = 'documentos') = 1, 'A vê só os arquivos da própria obra');
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO storage.objects (bucket_id, name)
    SELECT 'documentos', id || '/app-1.pdf' FROM t_obras WHERE nome = 'Obra B'$q$),
  'A não envia arquivo para a obra de B'
);
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO storage.objects (bucket_id, name)
    SELECT 'documentos', id || '/3B7F12.pdf' FROM t_obras WHERE nome = 'Obra A'$q$),
  'app não grava no caminho de mensagens do WhatsApp'
);
INSERT INTO storage.objects (bucket_id, name) SELECT 'documentos', id || '/app-1.pdf' FROM t_obras WHERE nome = 'Obra A';
INSERT INTO public.documentos (obra_id, whatsapp_message_id, remetente, tipo_midia, mime_type, tamanho_bytes, storage_path)
SELECT id, 'app:1', 'A', 'documento', 'application/pdf', 1, id || '/app-1.pdf' FROM t_obras WHERE nome = 'Obra A';
SELECT pg_temp.ok((SELECT count(*) FROM public.documentos) = 2, 'membro registra arquivo importado no app');
SELECT pg_temp.ok(
  pg_temp.bloqueado($q$INSERT INTO public.documentos (obra_id, whatsapp_message_id, remetente, tipo_midia, mime_type, tamanho_bytes, storage_path)
    SELECT id, 'msg-falsa', 'A', 'documento', 'application/pdf', 1, id || '/app-2.pdf' FROM t_obras WHERE nome = 'Obra A'$q$),
  'app não cria documento com id de mensagem do WhatsApp'
);
SELECT pg_temp.ok(pg_temp.bloqueado($q$DELETE FROM public.documentos$q$) OR (SELECT count(*) FROM public.documentos) = 2, 'membro não apaga documentos');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------------

SET LOCAL ROLE anon;
SELECT pg_temp.ok(pg_temp.bloqueado('SELECT count(*) FROM public.obras'), 'anon não lê obras');
SELECT pg_temp.ok(pg_temp.bloqueado('SELECT count(*) FROM public.eventos_obra'), 'anon não lê eventos');
SELECT pg_temp.ok(pg_temp.bloqueado('SELECT count(*) FROM public.materiais'), 'anon não lê materiais');
SELECT pg_temp.ok(pg_temp.bloqueado('SELECT count(*) FROM public.documentos'), 'anon não lê documentos');
SELECT pg_temp.ok((SELECT count(*) FROM storage.objects WHERE bucket_id = 'documentos') = 0, 'anon não vê arquivos');
RESET ROLE;

\echo 'RLS: todos os testes passaram'
ROLLBACK;
