-- Aprovação automática por tipo de evento, configurada pelo dono da obra.
-- Tipos listados aqui são aprovados pela ingestão logo depois de gravados;
-- se a aprovação falhar, o evento fica na Triagem como antes.
ALTER TABLE public.obras
  ADD COLUMN aprovacao_automatica text[] NOT NULL DEFAULT '{}'
  CHECK (aprovacao_automatica <@ ARRAY['pendencia', 'gasto', 'diario', 'lista_materiais']::text[]);

-- A policy obras_update já restringe a escrita ao dono.
GRANT UPDATE (aprovacao_automatica) ON public.obras TO authenticated;
