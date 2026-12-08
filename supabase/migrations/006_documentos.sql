-- kullAi — Documentos da obra (notas, comprovantes e documentos recebidos).
--
-- * Arquivos no bucket privado `documentos`, em `<obra_id>/<arquivo>`.
-- * `documentos`: um registro por arquivo guardado. Liga-se aos eventos pela mensagem
--   (`whatsapp_message_id`), que também é a chave de idempotência.
-- * Guardados: PDF, Word e planilhas sempre; fotos só quando geram algum evento
--   (nota, comprovante). Áudio e texto nunca (a transcrição já fica no evento).
-- * A ingestão grava com a service role. Pelo app, o membro só envia arquivos de
--   importação ('app:...') da própria obra. Leitura só para membros da obra.

-- ---------------------------------------------------------------------------
-- Tabela
-- ---------------------------------------------------------------------------

CREATE TABLE public.documentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  whatsapp_message_id TEXT NOT NULL UNIQUE CHECK (char_length(whatsapp_message_id) BETWEEN 1 AND 200),
  remetente TEXT NOT NULL CHECK (char_length(remetente) BETWEEN 1 AND 200),
  tipo_midia TEXT NOT NULL CHECK (tipo_midia IN ('imagem', 'documento')),
  nome_arquivo TEXT CHECK (nome_arquivo IS NULL OR char_length(nome_arquivo) BETWEEN 1 AND 255),
  mime_type TEXT NOT NULL CHECK (char_length(mime_type) BETWEEN 1 AND 255),
  tamanho_bytes INTEGER NOT NULL CHECK (tamanho_bytes > 0),
  storage_path TEXT NOT NULL UNIQUE CHECK (char_length(storage_path) BETWEEN 1 AND 400),
  CHECK (split_part(storage_path, '/', 1) = obra_id::text)
);

CREATE INDEX idx_documentos_obra ON public.documentos(obra_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Bucket
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('documentos', 'documentos', false, 20 * 1024 * 1024)
ON CONFLICT (id) DO NOTHING;

-- Obra dona de um arquivo do bucket (primeira pasta do caminho); NULL se não for um uuid.
CREATE FUNCTION public.obra_do_arquivo(p_nome TEXT)
RETURNS UUID
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN split_part(p_nome, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN split_part(p_nome, '/', 1)::uuid
  END;
$$;

REVOKE ALL ON FUNCTION public.obra_do_arquivo(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obra_do_arquivo(text) TO authenticated;

CREATE POLICY documentos_arquivo_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documentos' AND public.is_obra_member(public.obra_do_arquivo(name)));

-- Upload pelo app: só arquivos de importação (`<obra>/app-...`) de obra da qual é membro.
CREATE POLICY documentos_arquivo_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documentos'
    AND public.is_obra_member(public.obra_do_arquivo(name))
    AND split_part(name, '/', 2) LIKE 'app-%'
  );

-- ---------------------------------------------------------------------------
-- Privilégios e RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.documentos FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.documentos FROM authenticated;
GRANT INSERT (obra_id, whatsapp_message_id, remetente, tipo_midia, nome_arquivo, mime_type, tamanho_bytes, storage_path)
  ON public.documentos TO authenticated;

ALTER TABLE public.documentos ENABLE ROW LEVEL SECURITY;

CREATE POLICY documentos_select ON public.documentos FOR SELECT TO authenticated
  USING (public.is_obra_member(obra_id));
CREATE POLICY documentos_insert_app ON public.documentos FOR INSERT TO authenticated
  WITH CHECK (
    public.is_obra_member(obra_id)
    AND whatsapp_message_id LIKE 'app:%'
    AND split_part(storage_path, '/', 2) LIKE 'app-%'
  );
