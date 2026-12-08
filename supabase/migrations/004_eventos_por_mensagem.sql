-- Uma mensagem pode gerar vários eventos (ex.: um áudio com um gasto e uma pendência).
-- `parte` numera os eventos da mesma mensagem (0, 1, 2…). A idempotência passa a ser por
-- (whatsapp_message_id, parte); todos os eventos de uma mensagem entram num único INSERT.

ALTER TABLE public.eventos_obra
  ADD COLUMN parte smallint NOT NULL DEFAULT 0 CHECK (parte BETWEEN 0 AND 9);

ALTER TABLE public.eventos_obra DROP CONSTRAINT eventos_obra_whatsapp_message_id_key;
ALTER TABLE public.eventos_obra
  ADD CONSTRAINT eventos_obra_mensagem_parte_key UNIQUE (whatsapp_message_id, parte);

-- Upload pelo app (ver 003): `insertEventos` envia `parte` explicitamente.
GRANT INSERT (parte) ON public.eventos_obra TO authenticated;
