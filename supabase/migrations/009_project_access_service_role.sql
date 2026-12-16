-- project_access() for the service role (WhatsApp ingestion) has no signed-in user:
-- `v_owner = v_user` was NULL, the app's schema expects a boolean and every message
-- of every linked project failed after the group was linked. With no user, is_owner is false.

CREATE OR REPLACE FUNCTION public.project_access(p_project UUID)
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
  RETURN jsonb_build_object(
    'can_write', v_reason IS NULL,
    'reason', v_reason,
    'is_owner', v_user IS NOT NULL AND v_owner = v_user
  );
END;
$$;
