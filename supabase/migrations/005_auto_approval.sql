-- Auto-approval per event type, configured by the project owner.
-- Types listed here are approved by ingestion right after being stored;
-- if approval fails, the event stays in Triage as before.
ALTER TABLE public.projects
  ADD COLUMN auto_approve_types text[] NOT NULL DEFAULT '{}'
  CHECK (auto_approve_types <@ ARRAY['task', 'expense', 'daily_log', 'materials_list']::text[]);

-- The projects_update policy already restricts writes to the owner.
GRANT UPDATE (auto_approve_types) ON public.projects TO authenticated;
