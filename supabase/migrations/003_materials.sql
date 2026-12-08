-- kullAi — Materials list per project (planned vs purchased).
--
-- * materials: the project's planned items. `match_key` (normalized section|description|unit, computed in
--   the app) identifies the item across spreadsheet versions.
-- * expense_materials: links approved expenses to the items they purchased (one invoice may cover several items).
-- * project_events gets the 'materials_list' type: a list proposal that goes through Triage.
-- * Through the UI, the user may create only 'materials_list' events (upload/link), with id 'app:...'.

-- ---------------------------------------------------------------------------
-- project_events: new type
-- ---------------------------------------------------------------------------

ALTER TABLE public.project_events DROP CONSTRAINT project_events_event_type_check;
ALTER TABLE public.project_events ADD CONSTRAINT project_events_event_type_check
  CHECK (event_type IN ('task', 'expense', 'daily_log', 'materials_list', 'ignore'));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  section TEXT CHECK (section IS NULL OR char_length(section) BETWEEN 1 AND 120),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 1 AND 300),
  unit TEXT CHECK (unit IS NULL OR char_length(unit) BETWEEN 1 AND 30),
  quantity NUMERIC(14, 3) CHECK (quantity IS NULL OR quantity > 0),
  unit_price NUMERIC(14, 2) CHECK (unit_price IS NULL OR unit_price >= 0),
  planned_amount NUMERIC(14, 2) CHECK (planned_amount IS NULL OR planned_amount >= 0),
  supplier TEXT CHECK (supplier IS NULL OR char_length(supplier) BETWEEN 1 AND 160),
  match_key TEXT NOT NULL CHECK (char_length(match_key) BETWEEN 1 AND 500),
  purchased BOOLEAN NOT NULL DEFAULT false,
  source_event_id UUID REFERENCES public.project_events(id) ON DELETE SET NULL,
  UNIQUE (project_id, match_key)
);

CREATE INDEX idx_materials_project ON public.materials(project_id, section, description);

CREATE TABLE public.expense_materials (
  event_id UUID NOT NULL REFERENCES public.project_events(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, material_id)
);

CREATE INDEX idx_expense_materials_material ON public.expense_materials(material_id);

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.materials_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER materials_touch BEFORE UPDATE ON public.materials
  FOR EACH ROW EXECUTE FUNCTION public.materials_touch();

-- Event (expense) and material from the same project, and the user is a member of it.
CREATE FUNCTION public.expense_material_valid(p_event UUID, p_material UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.project_events e
    JOIN public.materials m ON m.project_id = e.project_id
    WHERE e.id = p_event
      AND m.id = p_material
      AND e.event_type = 'expense'
      AND public.is_project_member(e.project_id)
  );
$$;

CREATE FUNCTION public.expense_event_project(p_event UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT project_id FROM public.project_events WHERE id = p_event;
$$;

/*
 * Applies a list proposal approved in Triage, in a single transaction.
 * SECURITY INVOKER: the user's RLS policies apply to every write.
 *   p_new:     [{match_key, section, description, unit, quantity, unit_price, planned_amount, supplier}]
 *   p_changed: [{id, section, description, unit, quantity, unit_price, planned_amount, supplier}]
 *   p_remove:  ids; purchased items or items linked to expenses are never removed.
 */
CREATE FUNCTION public.apply_materials_list(
  p_event UUID,
  p_new JSONB,
  p_changed JSONB,
  p_remove UUID[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_project UUID;
BEGIN
  UPDATE public.project_events
     SET status = 'approved'
   WHERE id = p_event AND event_type = 'materials_list' AND status = 'pending_review'
  RETURNING project_id INTO v_project;

  IF v_project IS NULL THEN
    RAISE EXCEPTION 'event_unavailable' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.materials
    (project_id, match_key, section, description, unit, quantity, unit_price, planned_amount, supplier, source_event_id)
  SELECT v_project, n.match_key, n.section, n.description, n.unit, n.quantity, n.unit_price, n.planned_amount, n.supplier, p_event
    FROM jsonb_to_recordset(coalesce(p_new, '[]'::jsonb)) AS n(
      match_key TEXT, section TEXT, description TEXT, unit TEXT,
      quantity NUMERIC, unit_price NUMERIC, planned_amount NUMERIC, supplier TEXT
    )
  ON CONFLICT (project_id, match_key) DO UPDATE
    SET section = EXCLUDED.section,
        description = EXCLUDED.description,
        unit = EXCLUDED.unit,
        quantity = EXCLUDED.quantity,
        unit_price = EXCLUDED.unit_price,
        planned_amount = EXCLUDED.planned_amount,
        supplier = EXCLUDED.supplier,
        source_event_id = EXCLUDED.source_event_id;

  UPDATE public.materials m
     SET section = a.section,
         description = a.description,
         unit = a.unit,
         quantity = a.quantity,
         unit_price = a.unit_price,
         planned_amount = a.planned_amount,
         supplier = a.supplier,
         source_event_id = p_event
    FROM jsonb_to_recordset(coalesce(p_changed, '[]'::jsonb)) AS a(
      id UUID, section TEXT, description TEXT, unit TEXT,
      quantity NUMERIC, unit_price NUMERIC, planned_amount NUMERIC, supplier TEXT
    )
   WHERE m.id = a.id AND m.project_id = v_project;

  DELETE FROM public.materials m
   WHERE m.project_id = v_project
     AND m.id = ANY (coalesce(p_remove, '{}'::uuid[]))
     AND NOT m.purchased
     AND NOT EXISTS (SELECT 1 FROM public.expense_materials x WHERE x.material_id = m.id);
END;
$$;

/*
 * Approves an expense from Triage with the reviewed data and links the list items it purchased.
 * SECURITY INVOKER (user's RLS). Items from another project are rejected by the expense_materials policy.
 */
CREATE FUNCTION public.approve_expense(p_event UUID, p_data JSONB, p_material_ids UUID[])
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_project UUID;
BEGIN
  UPDATE public.project_events
     SET status = 'approved', extracted_data = p_data
   WHERE id = p_event AND event_type = 'expense' AND status = 'pending_review'
  RETURNING project_id INTO v_project;

  IF v_project IS NULL THEN
    RAISE EXCEPTION 'event_unavailable' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.expense_materials (event_id, material_id)
  SELECT p_event, item FROM unnest(coalesce(p_material_ids, '{}'::uuid[])) AS item
  ON CONFLICT DO NOTHING;

  UPDATE public.materials SET purchased = true
   WHERE project_id = v_project AND id = ANY (coalesce(p_material_ids, '{}'::uuid[])) AND NOT purchased;
END;
$$;

REVOKE ALL ON FUNCTION
  public.materials_touch(),
  public.expense_material_valid(uuid, uuid),
  public.expense_event_project(uuid),
  public.apply_materials_list(uuid, jsonb, jsonb, uuid[]),
  public.approve_expense(uuid, jsonb, uuid[])
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.expense_material_valid(uuid, uuid),
  public.expense_event_project(uuid),
  public.apply_materials_list(uuid, jsonb, jsonb, uuid[]),
  public.approve_expense(uuid, jsonb, uuid[])
TO authenticated;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.materials, public.expense_materials FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.materials, public.expense_materials FROM authenticated;

GRANT INSERT (project_id, match_key, section, description, unit, quantity, unit_price, planned_amount, supplier, source_event_id)
  ON public.materials TO authenticated;
GRANT UPDATE (section, description, unit, quantity, unit_price, planned_amount, supplier, purchased, source_event_id)
  ON public.materials TO authenticated;
GRANT DELETE ON public.materials TO authenticated;

GRANT INSERT (event_id, material_id) ON public.expense_materials TO authenticated;
GRANT DELETE ON public.expense_materials TO authenticated;

-- Spreadsheet upload through the UI: only list proposals, with their own id.
-- `status` is in the GRANT because the app sends it explicitly; the policy only accepts 'pending_review'.
GRANT INSERT (project_id, whatsapp_message_id, sender, media_type, event_type, status, extracted_data, original_text)
  ON public.project_events TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_materials ENABLE ROW LEVEL SECURITY;

CREATE POLICY materials_select ON public.materials FOR SELECT TO authenticated
  USING (public.is_project_member(project_id));
CREATE POLICY materials_insert ON public.materials FOR INSERT TO authenticated
  WITH CHECK (public.is_project_member(project_id));
CREATE POLICY materials_update ON public.materials FOR UPDATE TO authenticated
  USING (public.is_project_member(project_id)) WITH CHECK (public.is_project_member(project_id));
CREATE POLICY materials_delete ON public.materials FOR DELETE TO authenticated
  USING (public.is_project_member(project_id));

CREATE POLICY expense_materials_select ON public.expense_materials FOR SELECT TO authenticated
  USING (public.is_project_member(public.expense_event_project(event_id)));
CREATE POLICY expense_materials_insert ON public.expense_materials FOR INSERT TO authenticated
  WITH CHECK (public.expense_material_valid(event_id, material_id));
CREATE POLICY expense_materials_delete ON public.expense_materials FOR DELETE TO authenticated
  USING (public.is_project_member(public.expense_event_project(event_id)));

CREATE POLICY project_events_insert_list ON public.project_events FOR INSERT TO authenticated
  WITH CHECK (
    public.is_project_member(project_id)
    AND event_type = 'materials_list'
    AND status = 'pending_review'
    AND done = false
    AND whatsapp_message_id LIKE 'app:%'
  );
