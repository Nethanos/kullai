-- Multi-client isolation tests (RLS + column privileges + RPCs).
--
--   npm run test:rls            (local database from `supabase start`)
--
-- Runs everything inside a transaction and ROLLBACKs at the end: leaves no data behind.
-- Each failing assertion aborts with "FAILED: ...".

\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
BEGIN;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE FUNCTION pg_temp.as_user(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;

CREATE FUNCTION pg_temp.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', msg; END IF;
  RAISE NOTICE 'ok: %', msg;
END $$;

-- Runs SQL as the current user and returns true if it is blocked (permission/RLS error).
CREATE FUNCTION pg_temp.blocked(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN insufficient_privilege OR check_violation OR raise_exception THEN
  RETURN true;
END $$;

GRANT EXECUTE ON FUNCTION pg_temp.ok(boolean, text), pg_temp.blocked(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Data: A (owner of project A), B (owner of project B), C (invited to A)
-- ---------------------------------------------------------------------------

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local');

SELECT pg_temp.ok((SELECT count(*) FROM public.profiles WHERE email IN ('a@test.local', 'b@test.local', 'c@test.local')) = 3, 'trigger creates profiles');

-- A creates a project through the API (as authenticated)
SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.projects (name, planned_budget) VALUES ('Project A', 100000);
SELECT pg_temp.ok((SELECT count(*) FROM public.projects) = 1, 'A sees own project');
SELECT pg_temp.ok(
  (SELECT role FROM public.project_members WHERE user_id = 'aaaaaaaa-0000-4000-8000-000000000001') = 'owner',
  'trigger makes the creator owner'
);
SELECT pg_temp.ok((SELECT link_code FROM public.projects) ~ '^OBRA-[A-HJ-NP-Z2-9]{6}$', 'project is created with a link code');
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.projects (name, whatsapp_group_jid) VALUES ('X', 'group@g.us')$q$),
  'client cannot set whatsapp_group_jid on create'
);
SELECT pg_temp.ok(
  pg_temp.blocked($q$UPDATE public.projects SET whatsapp_group_jid = 'someone-elses-group@g.us'$q$),
  'owner cannot change whatsapp_group_jid directly (only via code in the group)'
);
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.projects (name, created_by) VALUES ('X', 'bbbbbbbb-0000-4000-8000-000000000002')$q$),
  'cannot create a project on behalf of another user'
);
SELECT pg_temp.ok((SELECT auto_approve_types FROM public.projects) = '{}', 'project is created without auto-approval');
UPDATE public.projects SET auto_approve_types = '{expense,daily_log}';
SELECT pg_temp.ok((SELECT auto_approve_types FROM public.projects) = '{expense,daily_log}', 'owner enables auto-approval');
SELECT pg_temp.ok(
  pg_temp.blocked($q$UPDATE public.projects SET auto_approve_types = '{ignore}'$q$),
  'auto-approval only accepts known types'
);
UPDATE public.projects SET auto_approve_types = '{}';
RESET ROLE;

-- B creates their own project
SELECT pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000002');
INSERT INTO public.projects (name) VALUES ('Project B');
RESET ROLE;

-- Project ids for the tests (read as superuser).
CREATE TEMP TABLE t_projects AS
  SELECT id, name FROM public.projects
  WHERE created_by IN ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');
GRANT SELECT ON t_projects TO authenticated;

-- Ingestion (service role / superuser): one event in each project
INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
SELECT id, 'msg-' || name, 'Someone', 'text', 'expense',
       '{"description":"Cement","total_amount":100,"category":"material","payee":null,"paid_on":null}', 'x'
FROM t_projects;

-- A message with two subjects becomes two parts; the retry (same message and part) does not duplicate.
INSERT INTO public.project_events (project_id, whatsapp_message_id, part, sender, media_type, event_type, extracted_data, original_text)
SELECT id, 'msg-two-parts', p, 'Someone', 'audio', 'daily_log', '{"area":"Living room","progress":"x","crew":null}', 'x'
FROM t_projects, generate_series(0, 1) AS p WHERE name = 'Project A';
INSERT INTO public.project_events (project_id, whatsapp_message_id, part, sender, media_type, event_type, extracted_data, original_text)
SELECT id, 'msg-two-parts', p, 'Someone', 'audio', 'daily_log', '{"area":"Living room","progress":"x","crew":null}', 'x'
FROM t_projects, generate_series(0, 1) AS p WHERE name = 'Project A'
ON CONFLICT (whatsapp_message_id, part) DO NOTHING;
SELECT pg_temp.ok(
  (SELECT count(*) FROM public.project_events WHERE whatsapp_message_id = 'msg-two-parts') = 2,
  'message with two subjects: two parts, no duplicates on retry'
);
DELETE FROM public.project_events WHERE whatsapp_message_id = 'msg-two-parts';

-- ---------------------------------------------------------------------------
-- Isolation between clients
-- ---------------------------------------------------------------------------

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok((SELECT count(*) FROM public.projects) = 1, 'A does not see B''s project');
SELECT pg_temp.ok((SELECT count(*) FROM public.project_events) = 1, 'A sees only own project''s events');
SELECT pg_temp.ok((SELECT count(*) FROM public.profiles) = 1, 'A does not see profiles of users without a shared project');
UPDATE public.project_events SET status = 'approved' WHERE project_id = (SELECT id FROM t_projects WHERE name = 'Project B');
UPDATE public.projects SET name = 'hijacked' WHERE id = (SELECT id FROM t_projects WHERE name = 'Project B');
RESET ROLE;
SELECT pg_temp.ok((SELECT status FROM public.project_events WHERE whatsapp_message_id = 'msg-Project B') = 'pending_review', 'A cannot change B''s event');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.projects WHERE name = 'Project B'), 'A cannot change B''s project');

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
    SELECT id, 'forged', 'x', 'text', 'daily_log', '{}', 'x' FROM public.projects LIMIT 1$q$),
  'user cannot insert events (ingestion only)'
);
SELECT pg_temp.ok(
  pg_temp.blocked($q$UPDATE public.project_events SET project_id = project_id, sender = 'forged'$q$),
  'user can only change status/done/extracted_data'
);
UPDATE public.project_events SET status = 'approved';
SELECT pg_temp.ok((SELECT status FROM public.project_events) = 'approved', 'member approves own project''s event');
SELECT pg_temp.ok(
  pg_temp.blocked(format('SELECT public.regenerate_link_code(%L)', (SELECT id FROM t_projects WHERE name = 'Project B'))),
  'A cannot regenerate the code of B''s project'
);
SELECT pg_temp.ok(
  public.regenerate_link_code((SELECT id FROM t_projects WHERE name = 'Project A')) ~ '^OBRA-',
  'owner regenerates own project''s code'
);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.project_invites (project_id, token_hash)
  SELECT id, encode(sha256(convert_to('token-valid', 'UTF8')), 'hex') FROM public.projects WHERE name = 'Project A';
RESET ROLE;
INSERT INTO public.project_invites (project_id, token_hash, expires_at, created_by)
  SELECT id, encode(sha256(convert_to('token-expired', 'UTF8')), 'hex'), now() - interval '1 day', 'aaaaaaaa-0000-4000-8000-000000000001'
  FROM public.projects WHERE name = 'Project A';

SELECT pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok((SELECT count(*) FROM public.project_invites) = 0, 'B does not see invites for A''s project');
INSERT INTO public.project_invites (project_id, token_hash) SELECT id, repeat('b', 64) FROM public.projects;
SELECT pg_temp.ok((SELECT count(*) FROM public.project_invites) = 1, 'B creates an invite for own project');
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.project_invites (project_id, token_hash) VALUES (%L, repeat('c', 64))$q$,
    (SELECT id FROM t_projects WHERE name = 'Project A')
  )),
  'B cannot create an invite for A''s project'
);
RESET ROLE;

SELECT pg_temp.as_user('cccccccc-0000-4000-8000-000000000003');
SELECT pg_temp.ok(pg_temp.blocked($q$SELECT public.accept_invite('token-expired')$q$), 'expired invite is rejected');
SELECT pg_temp.ok(pg_temp.blocked($q$SELECT public.accept_invite('token-nonexistent')$q$), 'invalid invite is rejected');
SELECT pg_temp.ok((SELECT count(*) FROM public.projects) = 0, 'C sees no projects before accepting');
SELECT public.accept_invite('token-valid');
SELECT pg_temp.ok((SELECT count(*) FROM public.projects WHERE name = 'Project A') = 1, 'C sees A''s project after accepting');
SELECT pg_temp.ok((SELECT count(*) FROM public.project_events) = 1, 'C sees events of A''s project');
SELECT pg_temp.ok((SELECT count(*) FROM public.profiles) = 2, 'C sees the owner''s profile (shared project)');
UPDATE public.projects SET name = 'edited by member';
UPDATE public.projects SET auto_approve_types = '{materials_list}';
SELECT pg_temp.ok(
  (SELECT auto_approve_types FROM public.projects WHERE name = 'Project A') = '{}',
  'member cannot enable auto-approval'
);
SELECT pg_temp.ok((SELECT count(*) FROM public.projects WHERE name = 'edited by member') = 0, 'member cannot edit project data');
DELETE FROM public.project_members WHERE role = 'owner';
SELECT pg_temp.ok((SELECT count(*) FROM public.project_members WHERE role = 'owner') = 1, 'member cannot remove the owner');
RESET ROLE;

SELECT pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok(pg_temp.blocked($q$SELECT public.accept_invite('token-valid')$q$), 'single-use invite does not work for another person');
RESET ROLE;

-- Owner removes the invitee
SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
DELETE FROM public.project_members WHERE user_id = 'cccccccc-0000-4000-8000-000000000003';
RESET ROLE;
SELECT pg_temp.as_user('cccccccc-0000-4000-8000-000000000003');
SELECT pg_temp.ok((SELECT count(*) FROM public.projects) = 0, 'C loses access when removed');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Materials list
-- ---------------------------------------------------------------------------

-- List proposal created by the app (upload) and a pending expense from ingestion.
-- Same shape as `insertEvents`: explicit status and part, ON CONFLICT DO NOTHING.
SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.project_events (project_id, whatsapp_message_id, part, sender, media_type, event_type, status, extracted_data, original_text)
  SELECT id, 'app:list-1', 0, 'A', 'document', 'materials_list', 'pending_review', '{"title":"x","items":[]}', 'x' FROM t_projects WHERE name = 'Project A'
  ON CONFLICT (whatsapp_message_id, part) DO NOTHING;
SELECT pg_temp.ok((SELECT count(*) FROM public.project_events WHERE whatsapp_message_id = 'app:list-1') = 1, 'member imports a list through the app');
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, status, extracted_data, original_text)
       VALUES (%L, 'app:list-approved', 'A', 'document', 'materials_list', 'approved', '{}', 'x')$q$,
    (SELECT id FROM t_projects WHERE name = 'Project A')
  )),
  'app cannot create an already-approved list'
);
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
       VALUES (%L, '3EB0FAKE', 'A', 'document', 'materials_list', '{}', 'x')$q$,
    (SELECT id FROM t_projects WHERE name = 'Project A')
  )),
  'app cannot use a WhatsApp message id'
);
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
       VALUES (%L, 'app:expense', 'A', 'text', 'expense', '{}', 'x')$q$,
    (SELECT id FROM t_projects WHERE name = 'Project A')
  )),
  'app cannot create an expense directly'
);
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
       VALUES (%L, 'app:list-b', 'A', 'document', 'materials_list', '{}', 'x')$q$,
    (SELECT id FROM t_projects WHERE name = 'Project B')
  )),
  'cannot import a list into someone else''s project'
);

SELECT public.apply_materials_list(
  (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'app:list-1'),
  '[{"match_key":"|cement|bag","section":null,"description":"Cement","unit":"bag","quantity":10,"unit_price":30,"planned_amount":300,"supplier":null},
    {"match_key":"|sand|m³","section":null,"description":"Sand","unit":"m³","quantity":2,"unit_price":150,"planned_amount":300,"supplier":null}]',
  '[]',
  '{}'
);
SELECT pg_temp.ok((SELECT count(*) FROM public.materials) = 2, 'applying a list creates items');
SELECT pg_temp.ok(
  (SELECT status FROM public.project_events WHERE whatsapp_message_id = 'app:list-1') = 'approved',
  'applying a list approves the proposal'
);
SELECT pg_temp.ok(
  pg_temp.blocked(format('SELECT public.apply_materials_list(%L, ''[]'', ''[]'', ''{}'')',
    (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'app:list-1'))),
  'proposal is not applied twice'
);
RESET ROLE;

CREATE TEMP TABLE t_mat AS SELECT id, description, project_id FROM public.materials;
GRANT SELECT ON t_mat TO authenticated;
INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
SELECT id, 'expense-' || name, 'Someone', 'text', 'expense',
       '{"description":"Cement","total_amount":290,"category":"material","payee":null,"paid_on":null}', 'x'
FROM t_projects;

SELECT pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000002');
SELECT pg_temp.ok((SELECT count(*) FROM public.materials) = 0, 'B does not see materials of A''s project');
UPDATE public.materials SET purchased = true;
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    $q$INSERT INTO public.materials (project_id, match_key, description) VALUES (%L, 'x', 'Intruder')$q$,
    (SELECT id FROM t_projects WHERE name = 'Project A')
  )),
  'B cannot create a material in A''s project'
);
SELECT pg_temp.ok(
  pg_temp.blocked(format(
    'INSERT INTO public.expense_materials (event_id, material_id) VALUES (%L, %L)',
    (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'expense-Project B'),
    (SELECT id FROM t_mat WHERE description = 'Cement')
  )),
  'an expense from one project cannot link an item from another'
);
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) FROM public.materials WHERE purchased AND project_id IN (SELECT id FROM t_projects)) = 0, 'B cannot mark A''s item as purchased');

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT public.approve_expense(
  (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'expense-Project A'),
  '{"description":"Cement","total_amount":290,"category":"material","payee":null,"paid_on":null,"suggested_material_ids":[]}',
  ARRAY[(SELECT id FROM t_mat WHERE description = 'Cement')]
);
SELECT pg_temp.ok((SELECT count(*) FROM public.expense_materials) = 1, 'approving an expense links the item');
SELECT pg_temp.ok((SELECT purchased FROM public.materials WHERE description = 'Cement'), 'linked item becomes purchased');
SELECT pg_temp.ok(
  pg_temp.blocked(format('SELECT public.approve_expense(%L, ''{}'', ''{}'')',
    (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'expense-Project B'))),
  'A cannot approve an expense from B''s project'
);

INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
  SELECT id, 'app:list-2', 'A', 'document', 'materials_list', '{"title":"x","items":[]}', 'x' FROM t_projects WHERE name = 'Project A';
SELECT public.apply_materials_list(
  (SELECT id FROM public.project_events WHERE whatsapp_message_id = 'app:list-2'),
  '[]', '[]', (SELECT array_agg(id) FROM t_mat)
);
SELECT pg_temp.ok(
  (SELECT array_agg(description) FROM public.materials) = ARRAY['Cement'],
  'new version removes pending items and keeps purchased ones'
);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Documents (table + private bucket)
-- ---------------------------------------------------------------------------

-- Ingestion (service role / superuser): one document and its file in each project.
INSERT INTO public.documents (project_id, whatsapp_message_id, sender, media_type, file_name, mime_type, size_bytes, storage_path)
SELECT id, 'doc-' || name, 'Someone', 'document', 'invoice.pdf', 'application/pdf', 1000, id || '/doc.pdf' FROM t_projects;
INSERT INTO storage.objects (bucket_id, name) SELECT 'documents', id || '/doc.pdf' FROM t_projects;
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.documents (project_id, whatsapp_message_id, sender, media_type, mime_type, size_bytes, storage_path)
    SELECT id, 'doc-x', 'F', 'document', 'application/pdf', 1, (SELECT id FROM t_projects WHERE name = 'Project B') || '/x.pdf' FROM t_projects WHERE name = 'Project A'$q$),
  'document cannot point to a file of another project'
);

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok((SELECT count(*) FROM public.documents) = 1, 'A sees only own project''s documents');
SELECT pg_temp.ok((SELECT count(*) FROM storage.objects WHERE bucket_id = 'documents') = 1, 'A sees only own project''s files');
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO storage.objects (bucket_id, name)
    SELECT 'documents', id || '/app-1.pdf' FROM t_projects WHERE name = 'Project B'$q$),
  'A cannot upload a file to B''s project'
);
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO storage.objects (bucket_id, name)
    SELECT 'documents', id || '/3B7F12.pdf' FROM t_projects WHERE name = 'Project A'$q$),
  'app cannot write to the WhatsApp message path'
);
INSERT INTO storage.objects (bucket_id, name) SELECT 'documents', id || '/app-1.pdf' FROM t_projects WHERE name = 'Project A';
INSERT INTO public.documents (project_id, whatsapp_message_id, sender, media_type, mime_type, size_bytes, storage_path)
SELECT id, 'app:1', 'A', 'document', 'application/pdf', 1, id || '/app-1.pdf' FROM t_projects WHERE name = 'Project A';
SELECT pg_temp.ok((SELECT count(*) FROM public.documents) = 2, 'member registers a file imported in the app');
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.documents (project_id, whatsapp_message_id, sender, media_type, mime_type, size_bytes, storage_path)
    SELECT id, 'msg-fake', 'A', 'document', 'application/pdf', 1, id || '/app-2.pdf' FROM t_projects WHERE name = 'Project A'$q$),
  'app cannot create a document with a WhatsApp message id'
);
SELECT pg_temp.ok(pg_temp.blocked($q$DELETE FROM public.documents$q$) OR (SELECT count(*) FROM public.documents) = 2, 'member cannot delete documents');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- AI usage and the AI's original extraction
-- ---------------------------------------------------------------------------

-- Ingestion (superuser) records a call and a new event keeps what the AI extracted.
INSERT INTO public.ai_usage (project_id, message_id, source, media_type, operation, model, input_tokens, output_tokens, latency_ms, ok)
SELECT id, 'msg-usage', 'whatsapp', 'text', 'classification', 'gemini-3.1-flash-lite', 1000, 100, 900, true FROM t_projects WHERE name = 'Project A';
INSERT INTO public.project_events (project_id, whatsapp_message_id, sender, media_type, event_type, extracted_data, original_text)
SELECT id, 'msg-ai-original', 'Someone', 'text', 'daily_log', '{"area":"Kitchen","progress":"x","crew":null}', 'x' FROM t_projects WHERE name = 'Project A';
SELECT pg_temp.ok(
  (SELECT ai_extracted_data = extracted_data FROM public.project_events WHERE whatsapp_message_id = 'msg-ai-original'),
  'insert keeps the AI''s original extraction'
);
SELECT pg_temp.ok(
  (SELECT round(cost_usd, 6) FROM public.ai_usage_costs WHERE message_id = 'msg-usage') = 0.000400,
  'cost view applies the model price'
);

SELECT pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.ai_usage'), 'users cannot read AI usage');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.ai_usage_costs'), 'users cannot read AI costs');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.ai_model_prices'), 'users cannot read model prices');
SELECT pg_temp.ok(
  pg_temp.blocked($q$INSERT INTO public.ai_usage (source, operation, model, input_tokens, output_tokens, latency_ms, ok) VALUES ('app', 'x', 'x', 0, 0, 0, true)$q$),
  'users cannot write AI usage'
);
UPDATE public.project_events SET extracted_data = '{"area":"Living room","progress":"y","crew":null}' WHERE whatsapp_message_id = 'msg-ai-original';
SELECT pg_temp.ok(
  pg_temp.blocked($q$UPDATE public.project_events SET ai_extracted_data = extracted_data WHERE whatsapp_message_id = 'msg-ai-original'$q$),
  'users cannot rewrite the AI''s original extraction'
);
RESET ROLE;
SELECT pg_temp.ok(
  (SELECT ai_extracted_data ->> 'area' = 'Kitchen' AND extracted_data ->> 'area' = 'Living room'
   FROM public.project_events WHERE whatsapp_message_id = 'msg-ai-original'),
  'Triage edit changes extracted_data and keeps the original'
);

-- ---------------------------------------------------------------------------
-- Anonymous
-- ---------------------------------------------------------------------------

SET LOCAL ROLE anon;
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.projects'), 'anon cannot read projects');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.project_events'), 'anon cannot read events');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.materials'), 'anon cannot read materials');
SELECT pg_temp.ok(pg_temp.blocked('SELECT count(*) FROM public.documents'), 'anon cannot read documents');
SELECT pg_temp.ok((SELECT count(*) FROM storage.objects WHERE bucket_id = 'documents') = 0, 'anon cannot see files');
RESET ROLE;

\echo 'RLS: all tests passed'
ROLLBACK;
