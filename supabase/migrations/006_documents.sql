-- kullAi — Project documents (invoices, receipts and documents received).
--
-- * Files in the private `documents` bucket, at `<project_id>/<file>`.
-- * `documents`: one row per stored file. Linked to events by message
--   (`whatsapp_message_id`), which is also the idempotency key.
-- * Stored: PDF, Word and spreadsheets always; photos only when they produce an event
--   (invoice, receipt). Audio and text never (the transcript already lives in the event).
-- * Ingestion writes with the service role. Through the app, a member only uploads
--   import files ('app:...') to their own project. Read access only for project members.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  whatsapp_message_id TEXT NOT NULL UNIQUE CHECK (char_length(whatsapp_message_id) BETWEEN 1 AND 200),
  sender TEXT NOT NULL CHECK (char_length(sender) BETWEEN 1 AND 200),
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'document')),
  file_name TEXT CHECK (file_name IS NULL OR char_length(file_name) BETWEEN 1 AND 255),
  mime_type TEXT NOT NULL CHECK (char_length(mime_type) BETWEEN 1 AND 255),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  storage_path TEXT NOT NULL UNIQUE CHECK (char_length(storage_path) BETWEEN 1 AND 400),
  CHECK (split_part(storage_path, '/', 1) = project_id::text)
);

CREATE INDEX idx_documents_project ON public.documents(project_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Bucket
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('documents', 'documents', false, 20 * 1024 * 1024)
ON CONFLICT (id) DO NOTHING;

-- Project that owns a bucket file (first folder of the path); NULL if it is not a uuid.
CREATE FUNCTION public.file_project(p_name TEXT)
RETURNS UUID
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN split_part(p_name, '/', 1)::uuid
  END;
$$;

REVOKE ALL ON FUNCTION public.file_project(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.file_project(text) TO authenticated;

CREATE POLICY documents_file_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND public.is_project_member(public.file_project(name)));

-- Upload through the app: only import files (`<project>/app-...`) of a project the user is a member of.
CREATE POLICY documents_file_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND public.is_project_member(public.file_project(name))
    AND split_part(name, '/', 2) LIKE 'app-%'
  );

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.documents FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.documents FROM authenticated;
GRANT INSERT (project_id, whatsapp_message_id, sender, media_type, file_name, mime_type, size_bytes, storage_path)
  ON public.documents TO authenticated;

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY documents_select ON public.documents FOR SELECT TO authenticated
  USING (public.is_project_member(project_id));
CREATE POLICY documents_insert_app ON public.documents FOR INSERT TO authenticated
  WITH CHECK (
    public.is_project_member(project_id)
    AND whatsapp_message_id LIKE 'app:%'
    AND split_part(storage_path, '/', 2) LIKE 'app-%'
  );
