-- 007 — AI cost and quality measurement.
--
-- ai_usage: one row per model call (tokens reported by the API itself), linked to the project and
-- the message, including messages the AI ignored (they cost too). Written only by the server
-- (service role); never exposed to users.
-- ai_model_prices: USD per 1M tokens by model and validity date; the ai_usage_costs view applies
-- the price in force on the day of each call (null cost = model without a registered price).
-- project_events.ai_extracted_data: what the AI extracted, frozen at insert, so the Triage edits
-- (extracted_data) can be compared with it.

-- ---------------------------------------------------------------------------
-- Usage
-- ---------------------------------------------------------------------------

CREATE TABLE public.ai_usage (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  -- WhatsApp message id, or 'app:<uuid>' for imports through the app.
  message_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('whatsapp', 'app')),
  -- Media of the message: text, audio, image, document.
  media_type TEXT,
  -- Which call: classification, list, list_chunk, expense_items...
  operation TEXT NOT NULL CHECK (char_length(operation) BETWEEN 1 AND 60),
  model TEXT NOT NULL CHECK (char_length(model) BETWEEN 1 AND 120),
  -- Prompt tokens (includes cached and audio tokens).
  input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
  cached_tokens INTEGER DEFAULT 0 NOT NULL CHECK (cached_tokens >= 0),
  audio_tokens INTEGER DEFAULT 0 NOT NULL CHECK (audio_tokens >= 0),
  output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
  thinking_tokens INTEGER DEFAULT 0 NOT NULL CHECK (thinking_tokens >= 0),
  -- Prompt tokens per modality as reported by the API ({"TEXT": 1500, "IMAGE": 1120, ...}).
  input_by_modality JSONB DEFAULT '{}'::jsonb NOT NULL,
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  -- false: the call was billed but its answer was rejected (empty, invalid JSON, outside the schema).
  ok BOOLEAN NOT NULL
);

CREATE INDEX idx_ai_usage_project_created ON public.ai_usage(project_id, created_at);
CREATE INDEX idx_ai_usage_created ON public.ai_usage(created_at);

-- ---------------------------------------------------------------------------
-- Prices (USD per 1M tokens; thinking is billed as output)
-- ---------------------------------------------------------------------------

CREATE TABLE public.ai_model_prices (
  model TEXT NOT NULL,
  valid_from DATE NOT NULL,
  input_usd NUMERIC(10, 4) NOT NULL CHECK (input_usd >= 0),
  -- Null: audio costs the same as other input.
  audio_input_usd NUMERIC(10, 4) CHECK (audio_input_usd >= 0),
  cached_input_usd NUMERIC(10, 4) NOT NULL CHECK (cached_input_usd >= 0),
  output_usd NUMERIC(10, 4) NOT NULL CHECK (output_usd >= 0),
  source TEXT NOT NULL,
  PRIMARY KEY (model, valid_from)
);

-- Standard tier, read at https://aistudio.google.com/docs/pricing on 2026-12-09.
-- gemini-3.5-flash (current default) is not listed there: its cost comes from the AI Studio bill
-- until a price is registered here.
INSERT INTO public.ai_model_prices (model, valid_from, input_usd, audio_input_usd, cached_input_usd, output_usd, source) VALUES
  ('gemini-3.8-flash', '2026-01-01', 0.75, NULL, 0.075, 3.75, 'aistudio.google.com/docs/pricing 2026-12-09 (introductory)'),
  ('gemini-3.8-flash', '2027-01-01', 1.50, NULL, 0.15, 7.50, 'aistudio.google.com/docs/pricing 2026-12-09 (announced)'),
  ('gemini-3.6-flash', '2026-01-01', 0.75, NULL, 0.075, 3.75, 'aistudio.google.com/docs/pricing 2026-12-09 (introductory)'),
  ('gemini-3.6-flash', '2027-01-01', 1.50, NULL, 0.15, 7.50, 'aistudio.google.com/docs/pricing 2026-12-09 (announced)'),
  ('gemini-3.5-flash-lite', '2026-01-01', 0.30, NULL, 0.03, 2.50, 'aistudio.google.com/docs/pricing 2026-12-09'),
  ('gemini-3.1-flash-lite', '2026-01-01', 0.25, 0.50, 0.025, 1.50, 'aistudio.google.com/docs/pricing 2026-12-09');

-- Cost of each call with the price in force on its day (UTC).
CREATE VIEW public.ai_usage_costs WITH (security_invoker = true) AS
SELECT
  u.*,
  p.valid_from AS price_valid_from,
  (
    (u.input_tokens - u.cached_tokens - u.audio_tokens) * p.input_usd
    + u.audio_tokens * coalesce(p.audio_input_usd, p.input_usd)
    + u.cached_tokens * p.cached_input_usd
    + (u.output_tokens + u.thinking_tokens) * p.output_usd
  ) / 1000000.0 AS cost_usd
FROM public.ai_usage u
LEFT JOIN LATERAL (
  SELECT * FROM public.ai_model_prices mp
  WHERE mp.model = u.model AND mp.valid_from <= (u.created_at AT TIME ZONE 'UTC')::date
  ORDER BY mp.valid_from DESC
  LIMIT 1
) p ON true;

-- Server only: no access for anon or authenticated users.
REVOKE ALL ON public.ai_usage, public.ai_model_prices, public.ai_usage_costs FROM anon, authenticated;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_prices ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- What the AI extracted, before Triage edits
-- ---------------------------------------------------------------------------

ALTER TABLE public.project_events ADD COLUMN ai_extracted_data JSONB;

CREATE FUNCTION public.project_events_keep_ai_data()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.ai_extracted_data := NEW.extracted_data;
  RETURN NEW;
END;
$$;

CREATE TRIGGER project_events_keep_ai_data
  BEFORE INSERT ON public.project_events
  FOR EACH ROW EXECUTE FUNCTION public.project_events_keep_ai_data();

REVOKE ALL ON FUNCTION public.project_events_keep_ai_data() FROM PUBLIC, anon, authenticated;

-- Events still waiting in Triage have not been edited yet; reviewed ones stay null (unknown).
UPDATE public.project_events SET ai_extracted_data = extracted_data WHERE status = 'pending_review';
