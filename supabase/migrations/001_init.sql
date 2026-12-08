CREATE TABLE IF NOT EXISTS project_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  whatsapp_message_id TEXT UNIQUE NOT NULL,
  sender TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('text', 'audio', 'image', 'document')),
  event_type TEXT NOT NULL CHECK (event_type IN ('task', 'expense', 'daily_log', 'ignore')),
  status TEXT DEFAULT 'pending_review' NOT NULL CHECK (status IN ('pending_review', 'approved', 'discarded')),
  done BOOLEAN DEFAULT false NOT NULL,
  extracted_data JSONB NOT NULL,
  original_text TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_events_status ON project_events(status);
CREATE INDEX IF NOT EXISTS idx_project_events_type ON project_events(event_type);

-- Access only via service role (server). No policies: anon/authenticated neither read nor write.
ALTER TABLE project_events ENABLE ROW LEVEL SECURITY;
