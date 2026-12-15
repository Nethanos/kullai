-- 008 — Billing: 14-day trial in the app, then a Stripe subscription.
--
-- Who pays: the owner of each project. Members invited to a project never pay.
-- Plans (Stripe prices with lookup keys, see scripts/stripe-setup.ts):
--   uma_obra      → 1 project active in the billing cycle
--   profissional  → 5 projects active in the billing cycle
-- Trial: 14 days from sign-up, no card, 1 project (each project is a WhatsApp group feeding the AI).
--
-- "Active in the cycle" counts every project that was active on any day of the
-- current cycle, so archiving and reactivating does not free a slot. A project
-- archived during the cycle keeps its slot until the cycle ends.
--
-- Read-only: when the owner's trial ended without a subscription, the subscription
-- is past due / unpaid / canceled, or the owner has more active projects than the
-- plan allows. Read-only blocks edits and stops recording WhatsApp messages;
-- archiving projects and paying stay available. Edits are checked by the app
-- (server actions and ingestion) through project_access(); creating and
-- reactivating projects is also enforced here by a trigger.
--
-- Stripe is the source of truth for subscriptions: only the webhook (service role)
-- writes the Stripe columns, always from a fresh read of the subscription.

-- ---------------------------------------------------------------------------
-- Billing accounts (one per user)
-- ---------------------------------------------------------------------------

CREATE TABLE public.billing_accounts (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  trial_started_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  trial_ends_at TIMESTAMPTZ DEFAULT (now() + interval '14 days') NOT NULL,
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  plan TEXT CHECK (plan IN ('uma_obra', 'profissional')),
  subscription_status TEXT CHECK (
    subscription_status IN ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')
  ),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  -- Set when the subscription is scheduled to end (canceled in the portal, still paid until then).
  cancel_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE FUNCTION public.handle_new_profile_billing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.billing_accounts (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_create_billing_account
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_profile_billing();

-- Existing users start their 14-day trial now.
INSERT INTO public.billing_accounts (user_id)
SELECT p.id FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- When each project was last archived (for "active in the cycle")
-- ---------------------------------------------------------------------------

ALTER TABLE public.projects ADD COLUMN archived_at TIMESTAMPTZ;

CREATE FUNCTION public.projects_track_archived_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'archived' AND OLD.status IS DISTINCT FROM 'archived' THEN
    NEW.archived_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_track_archived_at
  BEFORE UPDATE OF status ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_track_archived_at();

-- ---------------------------------------------------------------------------
-- Plan rules
-- ---------------------------------------------------------------------------

-- Internal helpers live in their own schema, outside the Data API: only the
-- SECURITY DEFINER functions and triggers below call them.
CREATE SCHEMA billing;
REVOKE ALL ON SCHEMA billing FROM PUBLIC;

CREATE FUNCTION billing.plan_limit(p_plan TEXT)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_plan WHEN 'uma_obra' THEN 1 WHEN 'profissional' THEN 5 ELSE 0 END;
$$;

/**
 * The user's billing state:
 *   state         subscribed | trial | payment_pending | canceled | trial_ended
 *   project_limit projects allowed in the cycle (0 = read-only)
 *   period_start  start of the cycle used to count projects
 * A valid subscription wins over the app trial; the app trial wins over a
 * subscription that is still being set up (abandoned checkout, first payment pending).
 */
CREATE FUNCTION billing.account_state(p_user UUID, OUT state TEXT, OUT project_limit INTEGER, OUT period_start TIMESTAMPTZ)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  a public.billing_accounts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.billing_accounts WHERE user_id = p_user;
  IF NOT FOUND THEN
    state := 'trial_ended'; project_limit := 0; period_start := now();
  ELSIF a.subscription_status IN ('active', 'trialing') AND a.plan IS NOT NULL THEN
    state := 'subscribed';
    project_limit := billing.plan_limit(a.plan);
    period_start := coalesce(a.current_period_start, a.trial_started_at);
  ELSIF a.trial_ends_at > now() THEN
    state := 'trial'; project_limit := 1; period_start := a.trial_started_at;
  ELSIF a.subscription_status IN ('past_due', 'unpaid', 'incomplete', 'paused') THEN
    state := 'payment_pending'; project_limit := 0; period_start := coalesce(a.current_period_start, a.trial_started_at);
  ELSIF a.subscription_status IN ('canceled', 'incomplete_expired') THEN
    state := 'canceled'; project_limit := 0; period_start := coalesce(a.current_period_start, a.trial_started_at);
  ELSE
    state := 'trial_ended'; project_limit := 0; period_start := a.trial_started_at;
  END IF;
END;
$$;

/** Projects owned by the user: active now, and active at some point since `p_since`. */
CREATE FUNCTION billing.project_counts(p_user UUID, p_since TIMESTAMPTZ, OUT active_now INTEGER, OUT active_in_cycle INTEGER)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    count(*) FILTER (WHERE p.status = 'active')::integer,
    count(*) FILTER (WHERE p.status = 'active' OR p.archived_at >= p_since)::integer
  FROM public.project_members m
  JOIN public.projects p ON p.id = m.project_id
  WHERE m.user_id = p_user AND m.role = 'owner';
$$;

/**
 * Why the user cannot edit, or NULL when they can:
 * trial_ended | canceled | payment_pending | over_limit.
 */
CREATE FUNCTION billing.block_reason(p_user UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s RECORD;
  c RECORD;
BEGIN
  SELECT * INTO s FROM billing.account_state(p_user);
  IF s.project_limit = 0 THEN
    RETURN s.state;
  END IF;
  SELECT * INTO c FROM billing.project_counts(p_user, s.period_start);
  IF c.active_now > s.project_limit THEN
    RETURN 'over_limit';
  END IF;
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- Creating or reactivating a project needs a free slot in the cycle
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.projects_enforce_plan_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner UUID;
  s RECORD;
  v_used INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'active' THEN
      RETURN NEW;
    END IF;
    v_owner := NEW.created_by;
  ELSE
    IF NOT (OLD.status = 'archived' AND NEW.status = 'active') THEN
      RETURN NEW;
    END IF;
    SELECT m.user_id INTO v_owner
    FROM public.project_members m
    WHERE m.project_id = NEW.id AND m.role = 'owner'
    ORDER BY m.created_at
    LIMIT 1;
  END IF;

  -- No owner (service scripts): nothing to bill.
  IF v_owner IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO s FROM billing.account_state(v_owner);
  IF s.project_limit = 0 THEN
    RAISE EXCEPTION 'kullai:billing_inactive' USING ERRCODE = 'P0001';
  END IF;

  -- Archived during this cycle: it still holds its slot, so reactivating is free.
  IF TG_OP = 'UPDATE' AND OLD.archived_at >= s.period_start THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer INTO v_used
  FROM public.project_members m
  JOIN public.projects p ON p.id = m.project_id
  WHERE m.user_id = v_owner
    AND m.role = 'owner'
    AND p.id <> NEW.id
    AND (p.status = 'active' OR p.archived_at >= s.period_start);

  IF v_used + 1 > s.project_limit THEN
    RAISE EXCEPTION 'kullai:plan_limit' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_enforce_plan_limit_insert
  BEFORE INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_enforce_plan_limit();

CREATE TRIGGER projects_enforce_plan_limit_update
  BEFORE UPDATE OF status ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_enforce_plan_limit();

-- ---------------------------------------------------------------------------
-- What the app reads
-- ---------------------------------------------------------------------------

/** The signed-in user's subscription, limits and usage (Assinatura page, notices). */
CREATE FUNCTION public.billing_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := (SELECT auth.uid());
  a public.billing_accounts%ROWTYPE;
  s RECORD;
  c RECORD;
BEGIN
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO a FROM public.billing_accounts WHERE user_id = v_user;
  SELECT * INTO s FROM billing.account_state(v_user);
  SELECT * INTO c FROM billing.project_counts(v_user, s.period_start);
  RETURN jsonb_build_object(
    'state', s.state,
    'plan', a.plan,
    'subscription_status', a.subscription_status,
    'project_limit', s.project_limit,
    'active_projects', c.active_now,
    'cycle_projects', c.active_in_cycle,
    'trial_ends_at', a.trial_ends_at,
    'current_period_end', a.current_period_end,
    'cancel_at', a.cancel_at,
    'has_customer', a.stripe_customer_id IS NOT NULL,
    'block_reason', billing.block_reason(v_user)
  );
END;
$$;

/**
 * Whether a project can be edited, from its owner's billing. Members and the
 * service role (ingestion) may call it; anyone else gets NULL.
 * Returns { "can_write": bool, "reason": text|null, "is_owner": bool }.
 */
CREATE FUNCTION public.project_access(p_project UUID)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := (SELECT auth.uid());
  v_owner UUID;
  v_reason TEXT;
BEGIN
  IF v_user IS NOT NULL AND NOT public.is_project_member(p_project) THEN
    RETURN NULL;
  END IF;
  SELECT m.user_id INTO v_owner
  FROM public.project_members m
  WHERE m.project_id = p_project AND m.role = 'owner'
  ORDER BY m.created_at
  LIMIT 1;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('can_write', true, 'reason', NULL, 'is_owner', false);
  END IF;
  v_reason := billing.block_reason(v_owner);
  RETURN jsonb_build_object('can_write', v_reason IS NULL, 'reason', v_reason, 'is_owner', v_owner = v_user);
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges + RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.billing_accounts FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.billing_accounts FROM authenticated;
ALTER TABLE public.billing_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY billing_accounts_select ON public.billing_accounts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON FUNCTION
  billing.plan_limit(text),
  billing.account_state(uuid),
  billing.project_counts(uuid, timestamptz),
  billing.block_reason(uuid)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
  public.handle_new_profile_billing(),
  public.projects_track_archived_at(),
  public.projects_enforce_plan_limit(),
  public.billing_overview(),
  public.project_access(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.billing_overview(), public.project_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.project_access(uuid) TO service_role;
