-- A message can produce several events (e.g. an audio with an expense and a task).
-- `part` numbers the events of the same message (0, 1, 2…). Idempotency is now by
-- (whatsapp_message_id, part); all events of a message go in a single INSERT.

ALTER TABLE public.project_events
  ADD COLUMN part smallint NOT NULL DEFAULT 0 CHECK (part BETWEEN 0 AND 9);

ALTER TABLE public.project_events DROP CONSTRAINT project_events_whatsapp_message_id_key;
ALTER TABLE public.project_events
  ADD CONSTRAINT project_events_message_part_key UNIQUE (whatsapp_message_id, part);

-- Upload through the app (see 003): `insertEvents` sends `part` explicitly.
GRANT INSERT (part) ON public.project_events TO authenticated;
