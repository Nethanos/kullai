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

CREATE INDEX IF NOT EXISTS idx_eventos_obra_status ON eventos_obra(status);
CREATE INDEX IF NOT EXISTS idx_eventos_obra_tipo ON eventos_obra(tipo_evento);

-- Acesso exclusivo via service role (servidor). Sem policies: anon/authenticated não leem nem escrevem.
ALTER TABLE eventos_obra ENABLE ROW LEVEL SECURITY;
