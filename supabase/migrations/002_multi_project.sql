-- 002 — Multi-project and multi-client.
--
-- Each client (Supabase Auth user) sees only the projects they are a member of.
-- Isolation is enforced by RLS; the UI uses the anon key + the user's session.
-- Ingestion (webhook/harness) keeps using the service role, which bypasses RLS.
--
-- Prerequisite: project_events empty (the project_id column is NOT NULL).

-- ---------------------------------------------------------------------------
-- Profiles (minimal mirror of auth.users for listing members)
-- ---------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT CHECK (name IS NULL OR char_length(name) <= 120),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE FUNCTION public.handle_auth_user_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name)
  VALUES (NEW.id, coalesce(NEW.email, ''), nullif(btrim(NEW.raw_user_meta_data ->> 'name'), ''))
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_change();

CREATE TRIGGER on_auth_user_email_changed
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_change();

-- ---------------------------------------------------------------------------
-- Projects
-- ---------------------------------------------------------------------------

CREATE TABLE public.projects (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  address TEXT CHECK (address IS NULL OR char_length(address) <= 240),
  planned_budget NUMERIC(14, 2) CHECK (planned_budget IS NULL OR planned_budget >= 0),
  start_date DATE,
  expected_end_date DATE,
  status TEXT DEFAULT 'active' NOT NULL CHECK (status IN ('active', 'archived')),
  -- Linked WhatsApp group (1 group = 1 project).
  whatsapp_group_jid TEXT UNIQUE,
  -- Code that, when sent in the group, links the group to the project. Null once linked.
  link_code TEXT UNIQUE CHECK (link_code IS NULL OR link_code ~ '^OBRA-[A-HJ-NP-Z2-9]{6}$'),
  CHECK (expected_end_date IS NULL OR start_date IS NULL OR expected_end_date >= start_date),
  CHECK (whatsapp_group_jid IS NULL OR link_code IS NULL)
);

CREATE TABLE public.project_members (
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX idx_project_members_user ON public.project_members(user_id);

CREATE TABLE public.project_invites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  -- SHA-256 (hex) of the token; the plaintext token is shown only once, to whoever generated it.
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '7 days') NOT NULL,
  accepted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ
);

CREATE INDEX idx_project_invites_project ON public.project_invites(project_id);

-- Events now belong to a project.
ALTER TABLE public.project_events
  ADD COLUMN project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE;

CREATE INDEX idx_project_events_project_status ON public.project_events(project_id, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.is_project_member(p_project UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members m
    WHERE m.project_id = p_project AND m.user_id = (SELECT auth.uid())
  );
$$;

CREATE FUNCTION public.is_project_owner(p_project UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members m
    WHERE m.project_id = p_project AND m.user_id = (SELECT auth.uid()) AND m.role = 'owner'
  );
$$;

-- true if the logged-in user and p_user share at least one project.
CREATE FUNCTION public.shares_project(p_user UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.project_members me
    JOIN public.project_members other ON other.project_id = me.project_id
    WHERE me.user_id = (SELECT auth.uid()) AND other.user_id = p_user
  );
$$;

-- OBRA-XXXXXX code using an alphabet without ambiguous characters (no I, O, 0, 1).
CREATE FUNCTION public.new_link_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  alphabet CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  code text;
BEGIN
  LOOP
    -- Bytes 0..5 of a v4 UUID are random.
    bytes := uuid_send(gen_random_uuid());
    code := 'OBRA-';
    FOR i IN 0..5 LOOP
      code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.link_code = code);
  END LOOP;
  RETURN code;
END;
$$;

CREATE FUNCTION public.projects_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.whatsapp_group_jid IS NULL AND NEW.link_code IS NULL THEN
    NEW.link_code := public.new_link_code();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_generate_link_code
  BEFORE INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_before_insert();

-- Whoever creates the project becomes its owner.
CREATE FUNCTION public.projects_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.project_members (project_id, user_id, role)
    VALUES (NEW.id, NEW.created_by, 'owner')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_add_owner
  AFTER INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_after_insert();

-- Owner unlinks the current group (if any) and gets a new code.
CREATE FUNCTION public.regenerate_link_code(p_project UUID)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  code text;
BEGIN
  IF NOT public.is_project_owner(p_project) THEN
    RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501';
  END IF;
  code := public.new_link_code();
  UPDATE public.projects
  SET whatsapp_group_jid = NULL, link_code = code
  WHERE id = p_project;
  RETURN code;
END;
$$;

-- Accepts an invite (single use, expires in 7 days). Returns the project.
CREATE FUNCTION public.accept_invite(p_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_invite public.project_invites;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_invite
  FROM public.project_invites
  WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_invalid' USING ERRCODE = 'P0001';
  END IF;

  IF v_invite.accepted_at IS NOT NULL THEN
    IF v_invite.accepted_by = v_uid THEN
      RETURN v_invite.project_id;
    END IF;
    RAISE EXCEPTION 'invite_used' USING ERRCODE = 'P0001';
  END IF;

  IF v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'invite_expired' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.project_members (project_id, user_id, role)
  VALUES (v_invite.project_id, v_uid, 'member')
  ON CONFLICT DO NOTHING;

  UPDATE public.project_invites
  SET accepted_by = v_uid, accepted_at = now()
  WHERE id = v_invite.id;

  RETURN v_invite.project_id;
END;
$$;

REVOKE ALL ON FUNCTION
  public.is_project_member(uuid),
  public.is_project_owner(uuid),
  public.shares_project(uuid),
  public.new_link_code(),
  public.regenerate_link_code(uuid),
  public.accept_invite(text),
  public.handle_auth_user_change(),
  public.projects_before_insert(),
  public.projects_after_insert()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.is_project_member(uuid),
  public.is_project_owner(uuid),
  public.shares_project(uuid),
  public.regenerate_link_code(uuid),
  public.accept_invite(text)
TO authenticated;

-- ---------------------------------------------------------------------------
-- Privileges (columns) + RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.profiles, public.projects, public.project_members, public.project_invites, public.project_events FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON public.profiles, public.projects, public.project_members, public.project_invites, public.project_events
  FROM authenticated;

GRANT UPDATE (name) ON public.profiles TO authenticated;
GRANT INSERT (name, address, planned_budget, start_date, expected_end_date) ON public.projects TO authenticated;
GRANT UPDATE (name, address, planned_budget, start_date, expected_end_date, status) ON public.projects TO authenticated;
GRANT DELETE ON public.project_members TO authenticated;
GRANT INSERT (project_id, token_hash) ON public.project_invites TO authenticated;
GRANT DELETE ON public.project_invites TO authenticated;
GRANT UPDATE (status, done, extracted_data) ON public.project_events TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_invites ENABLE ROW LEVEL SECURITY;
-- project_events already has RLS enabled (001).

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.shares_project(id));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

-- created_by = auth.uid() lets the creator read the project in the INSERT's RETURNING,
-- before the AFTER INSERT trigger registers them as owner.
CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated
  USING (public.is_project_member(id) OR created_by = (SELECT auth.uid()));
CREATE POLICY projects_insert ON public.projects FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()));
CREATE POLICY projects_update ON public.projects FOR UPDATE TO authenticated
  USING (public.is_project_owner(id)) WITH CHECK (public.is_project_owner(id));

CREATE POLICY project_members_select ON public.project_members FOR SELECT TO authenticated
  USING (public.is_project_member(project_id));
-- Owner removes members; a member may leave. The owner neither leaves nor is removed.
CREATE POLICY project_members_delete ON public.project_members FOR DELETE TO authenticated
  USING (role <> 'owner' AND (public.is_project_owner(project_id) OR user_id = (SELECT auth.uid())));

CREATE POLICY project_invites_select ON public.project_invites FOR SELECT TO authenticated
  USING (public.is_project_owner(project_id));
CREATE POLICY project_invites_insert ON public.project_invites FOR INSERT TO authenticated
  WITH CHECK (public.is_project_owner(project_id) AND created_by = (SELECT auth.uid()));
CREATE POLICY project_invites_delete ON public.project_invites FOR DELETE TO authenticated
  USING (public.is_project_owner(project_id));

CREATE POLICY project_events_select ON public.project_events FOR SELECT TO authenticated
  USING (public.is_project_member(project_id));
CREATE POLICY project_events_update ON public.project_events FOR UPDATE TO authenticated
  USING (public.is_project_member(project_id)) WITH CHECK (public.is_project_member(project_id));
