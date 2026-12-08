-- 002 — Multi-obra e multi-cliente.
--
-- Cada cliente (usuário do Supabase Auth) vê apenas as obras de que é membro.
-- O isolamento é garantido por RLS; a interface usa a anon key + sessão do usuário.
-- A ingestão (webhook/harness) continua usando a service role, que ignora RLS.
--
-- Pré-requisito: eventos_obra vazia (a coluna obra_id é NOT NULL).

-- ---------------------------------------------------------------------------
-- Perfis (espelho mínimo de auth.users para listar membros)
-- ---------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  nome TEXT CHECK (nome IS NULL OR char_length(nome) <= 120),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE FUNCTION public.handle_auth_user_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, nome)
  VALUES (NEW.id, coalesce(NEW.email, ''), nullif(btrim(NEW.raw_user_meta_data ->> 'nome'), ''))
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
-- Obras
-- ---------------------------------------------------------------------------

CREATE TABLE public.obras (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  nome TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
  endereco TEXT CHECK (endereco IS NULL OR char_length(endereco) <= 240),
  orcamento_previsto NUMERIC(14, 2) CHECK (orcamento_previsto IS NULL OR orcamento_previsto >= 0),
  data_inicio DATE,
  data_entrega_prevista DATE,
  status TEXT DEFAULT 'ativa' NOT NULL CHECK (status IN ('ativa', 'arquivada')),
  -- Grupo do WhatsApp vinculado (1 grupo = 1 obra).
  whatsapp_group_jid TEXT UNIQUE,
  -- Código que, enviado no grupo, vincula o grupo à obra. Nulo depois de vinculado.
  codigo_vinculo TEXT UNIQUE CHECK (codigo_vinculo IS NULL OR codigo_vinculo ~ '^OBRA-[A-HJ-NP-Z2-9]{6}$'),
  CHECK (data_entrega_prevista IS NULL OR data_inicio IS NULL OR data_entrega_prevista >= data_inicio),
  CHECK (whatsapp_group_jid IS NULL OR codigo_vinculo IS NULL)
);

CREATE TABLE public.obra_membros (
  obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  papel TEXT NOT NULL CHECK (papel IN ('dono', 'membro')),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  PRIMARY KEY (obra_id, user_id)
);

CREATE INDEX idx_obra_membros_user ON public.obra_membros(user_id);

CREATE TABLE public.obra_convites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
  -- SHA-256 (hex) do token; o token em claro só é exibido uma vez para quem gerou.
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '7 days') NOT NULL,
  accepted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ
);

CREATE INDEX idx_obra_convites_obra ON public.obra_convites(obra_id);

-- Eventos passam a pertencer a uma obra.
ALTER TABLE public.eventos_obra
  ADD COLUMN obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE;

CREATE INDEX idx_eventos_obra_obra_status ON public.eventos_obra(obra_id, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.is_obra_member(p_obra UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.obra_membros m
    WHERE m.obra_id = p_obra AND m.user_id = (SELECT auth.uid())
  );
$$;

CREATE FUNCTION public.is_obra_owner(p_obra UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.obra_membros m
    WHERE m.obra_id = p_obra AND m.user_id = (SELECT auth.uid()) AND m.papel = 'dono'
  );
$$;

-- true se o usuário logado e p_user participam de alguma obra em comum.
CREATE FUNCTION public.compartilha_obra(p_user UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.obra_membros eu
    JOIN public.obra_membros outro ON outro.obra_id = eu.obra_id
    WHERE eu.user_id = (SELECT auth.uid()) AND outro.user_id = p_user
  );
$$;

-- Código OBRA-XXXXXX com alfabeto sem caracteres ambíguos (sem I, O, 0, 1).
CREATE FUNCTION public.novo_codigo_vinculo()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  alfabeto CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  codigo text;
BEGIN
  LOOP
    -- Bytes 0..5 de um UUID v4 são aleatórios.
    bytes := uuid_send(gen_random_uuid());
    codigo := 'OBRA-';
    FOR i IN 0..5 LOOP
      codigo := codigo || substr(alfabeto, (get_byte(bytes, i) % 32) + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.obras o WHERE o.codigo_vinculo = codigo);
  END LOOP;
  RETURN codigo;
END;
$$;

CREATE FUNCTION public.obras_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.whatsapp_group_jid IS NULL AND NEW.codigo_vinculo IS NULL THEN
    NEW.codigo_vinculo := public.novo_codigo_vinculo();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER obras_gera_codigo
  BEFORE INSERT ON public.obras
  FOR EACH ROW EXECUTE FUNCTION public.obras_before_insert();

-- Quem cria a obra vira dono.
CREATE FUNCTION public.obras_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.obra_membros (obra_id, user_id, papel)
    VALUES (NEW.id, NEW.created_by, 'dono')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER obras_cria_dono
  AFTER INSERT ON public.obras
  FOR EACH ROW EXECUTE FUNCTION public.obras_after_insert();

-- Dono desvincula o grupo atual (se houver) e recebe um novo código.
CREATE FUNCTION public.regenerar_codigo_vinculo(p_obra UUID)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  codigo text;
BEGIN
  IF NOT public.is_obra_owner(p_obra) THEN
    RAISE EXCEPTION 'apenas_dono' USING ERRCODE = '42501';
  END IF;
  codigo := public.novo_codigo_vinculo();
  UPDATE public.obras
  SET whatsapp_group_jid = NULL, codigo_vinculo = codigo
  WHERE id = p_obra;
  RETURN codigo;
END;
$$;

-- Aceita um convite (uso único, expira em 7 dias). Retorna a obra.
CREATE FUNCTION public.aceitar_convite(p_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_convite public.obra_convites;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'nao_autenticado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_convite
  FROM public.obra_convites
  WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'convite_invalido' USING ERRCODE = 'P0001';
  END IF;

  IF v_convite.accepted_at IS NOT NULL THEN
    IF v_convite.accepted_by = v_uid THEN
      RETURN v_convite.obra_id;
    END IF;
    RAISE EXCEPTION 'convite_usado' USING ERRCODE = 'P0001';
  END IF;

  IF v_convite.expires_at < now() THEN
    RAISE EXCEPTION 'convite_expirado' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.obra_membros (obra_id, user_id, papel)
  VALUES (v_convite.obra_id, v_uid, 'membro')
  ON CONFLICT DO NOTHING;

  UPDATE public.obra_convites
  SET accepted_by = v_uid, accepted_at = now()
  WHERE id = v_convite.id;

  RETURN v_convite.obra_id;
END;
$$;

REVOKE ALL ON FUNCTION
  public.is_obra_member(uuid),
  public.is_obra_owner(uuid),
  public.compartilha_obra(uuid),
  public.novo_codigo_vinculo(),
  public.regenerar_codigo_vinculo(uuid),
  public.aceitar_convite(text),
  public.handle_auth_user_change(),
  public.obras_before_insert(),
  public.obras_after_insert()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.is_obra_member(uuid),
  public.is_obra_owner(uuid),
  public.compartilha_obra(uuid),
  public.regenerar_codigo_vinculo(uuid),
  public.aceitar_convite(text)
TO authenticated;

-- ---------------------------------------------------------------------------
-- Privilégios (colunas) + RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.profiles, public.obras, public.obra_membros, public.obra_convites, public.eventos_obra FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON public.profiles, public.obras, public.obra_membros, public.obra_convites, public.eventos_obra
  FROM authenticated;

GRANT UPDATE (nome) ON public.profiles TO authenticated;
GRANT INSERT (nome, endereco, orcamento_previsto, data_inicio, data_entrega_prevista) ON public.obras TO authenticated;
GRANT UPDATE (nome, endereco, orcamento_previsto, data_inicio, data_entrega_prevista, status) ON public.obras TO authenticated;
GRANT DELETE ON public.obra_membros TO authenticated;
GRANT INSERT (obra_id, token_hash) ON public.obra_convites TO authenticated;
GRANT DELETE ON public.obra_convites TO authenticated;
GRANT UPDATE (status, concluido, dados_extraidos) ON public.eventos_obra TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obra_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obra_convites ENABLE ROW LEVEL SECURITY;
-- eventos_obra já tem RLS habilitado (001).

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.compartilha_obra(id));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

-- created_by = auth.uid() permite ao criador ler a obra no RETURNING do INSERT,
-- antes de o trigger AFTER INSERT registrá-lo como dono.
CREATE POLICY obras_select ON public.obras FOR SELECT TO authenticated
  USING (public.is_obra_member(id) OR created_by = (SELECT auth.uid()));
CREATE POLICY obras_insert ON public.obras FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()));
CREATE POLICY obras_update ON public.obras FOR UPDATE TO authenticated
  USING (public.is_obra_owner(id)) WITH CHECK (public.is_obra_owner(id));

CREATE POLICY obra_membros_select ON public.obra_membros FOR SELECT TO authenticated
  USING (public.is_obra_member(obra_id));
-- Dono remove membros; membro pode sair. O dono não sai nem é removido.
CREATE POLICY obra_membros_delete ON public.obra_membros FOR DELETE TO authenticated
  USING (papel <> 'dono' AND (public.is_obra_owner(obra_id) OR user_id = (SELECT auth.uid())));

CREATE POLICY obra_convites_select ON public.obra_convites FOR SELECT TO authenticated
  USING (public.is_obra_owner(obra_id));
CREATE POLICY obra_convites_insert ON public.obra_convites FOR INSERT TO authenticated
  WITH CHECK (public.is_obra_owner(obra_id) AND created_by = (SELECT auth.uid()));
CREATE POLICY obra_convites_delete ON public.obra_convites FOR DELETE TO authenticated
  USING (public.is_obra_owner(obra_id));

CREATE POLICY eventos_obra_select ON public.eventos_obra FOR SELECT TO authenticated
  USING (public.is_obra_member(obra_id));
CREATE POLICY eventos_obra_update ON public.eventos_obra FOR UPDATE TO authenticated
  USING (public.is_obra_member(obra_id)) WITH CHECK (public.is_obra_member(obra_id));
