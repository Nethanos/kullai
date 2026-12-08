-- kullAi — Lista de materiais por obra (previsto x comprado).
--
-- * materiais: itens previstos da obra. `chave` (grupo|descrição|unidade normalizados, calculada no app)
--   identifica o item entre versões da planilha.
-- * gasto_materiais: liga gastos aprovados aos itens que eles compraram (uma NF pode cobrir vários itens).
-- * eventos_obra ganha o tipo 'lista_materiais': proposta de lista que passa pela Triagem.
-- * O usuário pode criar, pela interface, apenas eventos 'lista_materiais' (upload/link), com id 'app:...'.

-- ---------------------------------------------------------------------------
-- eventos_obra: novo tipo
-- ---------------------------------------------------------------------------

ALTER TABLE public.eventos_obra DROP CONSTRAINT eventos_obra_tipo_evento_check;
ALTER TABLE public.eventos_obra ADD CONSTRAINT eventos_obra_tipo_evento_check
  CHECK (tipo_evento IN ('pendencia', 'gasto', 'diario', 'lista_materiais', 'ignorar'));

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

CREATE TABLE public.materiais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  grupo TEXT CHECK (grupo IS NULL OR char_length(grupo) BETWEEN 1 AND 120),
  descricao TEXT NOT NULL CHECK (char_length(descricao) BETWEEN 1 AND 300),
  unidade TEXT CHECK (unidade IS NULL OR char_length(unidade) BETWEEN 1 AND 30),
  quantidade NUMERIC(14, 3) CHECK (quantidade IS NULL OR quantidade > 0),
  preco_unitario NUMERIC(14, 2) CHECK (preco_unitario IS NULL OR preco_unitario >= 0),
  valor_previsto NUMERIC(14, 2) CHECK (valor_previsto IS NULL OR valor_previsto >= 0),
  fornecedor TEXT CHECK (fornecedor IS NULL OR char_length(fornecedor) BETWEEN 1 AND 160),
  chave TEXT NOT NULL CHECK (char_length(chave) BETWEEN 1 AND 500),
  comprado BOOLEAN NOT NULL DEFAULT false,
  origem_evento_id UUID REFERENCES public.eventos_obra(id) ON DELETE SET NULL,
  UNIQUE (obra_id, chave)
);

CREATE INDEX idx_materiais_obra ON public.materiais(obra_id, grupo, descricao);

CREATE TABLE public.gasto_materiais (
  evento_id UUID NOT NULL REFERENCES public.eventos_obra(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materiais(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (evento_id, material_id)
);

CREATE INDEX idx_gasto_materiais_material ON public.gasto_materiais(material_id);

-- ---------------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.materiais_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER materiais_touch BEFORE UPDATE ON public.materiais
  FOR EACH ROW EXECUTE FUNCTION public.materiais_touch();

-- Evento (gasto) e material da mesma obra, e o usuário é membro dela.
CREATE FUNCTION public.gasto_material_valido(p_evento UUID, p_material UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.eventos_obra e
    JOIN public.materiais m ON m.obra_id = e.obra_id
    WHERE e.id = p_evento
      AND m.id = p_material
      AND e.tipo_evento = 'gasto'
      AND public.is_obra_member(e.obra_id)
  );
$$;

CREATE FUNCTION public.gasto_materiais_obra(p_evento UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT obra_id FROM public.eventos_obra WHERE id = p_evento;
$$;

/*
 * Aplica uma proposta de lista aprovada na Triagem, numa transação.
 * SECURITY INVOKER: as policies de RLS do usuário valem para cada escrita.
 *   p_novos:     [{chave, grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor}]
 *   p_alterados: [{id, grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor}]
 *   p_remover:   ids; itens comprados ou ligados a gastos nunca são removidos.
 */
CREATE FUNCTION public.aplicar_lista_materiais(
  p_evento UUID,
  p_novos JSONB,
  p_alterados JSONB,
  p_remover UUID[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_obra UUID;
BEGIN
  UPDATE public.eventos_obra
     SET status = 'aprovado'
   WHERE id = p_evento AND tipo_evento = 'lista_materiais' AND status = 'pendente_revisao'
  RETURNING obra_id INTO v_obra;

  IF v_obra IS NULL THEN
    RAISE EXCEPTION 'evento_indisponivel' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.materiais
    (obra_id, chave, grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor, origem_evento_id)
  SELECT v_obra, n.chave, n.grupo, n.descricao, n.unidade, n.quantidade, n.preco_unitario, n.valor_previsto, n.fornecedor, p_evento
    FROM jsonb_to_recordset(coalesce(p_novos, '[]'::jsonb)) AS n(
      chave TEXT, grupo TEXT, descricao TEXT, unidade TEXT,
      quantidade NUMERIC, preco_unitario NUMERIC, valor_previsto NUMERIC, fornecedor TEXT
    )
  ON CONFLICT (obra_id, chave) DO UPDATE
    SET grupo = EXCLUDED.grupo,
        descricao = EXCLUDED.descricao,
        unidade = EXCLUDED.unidade,
        quantidade = EXCLUDED.quantidade,
        preco_unitario = EXCLUDED.preco_unitario,
        valor_previsto = EXCLUDED.valor_previsto,
        fornecedor = EXCLUDED.fornecedor,
        origem_evento_id = EXCLUDED.origem_evento_id;

  UPDATE public.materiais m
     SET grupo = a.grupo,
         descricao = a.descricao,
         unidade = a.unidade,
         quantidade = a.quantidade,
         preco_unitario = a.preco_unitario,
         valor_previsto = a.valor_previsto,
         fornecedor = a.fornecedor,
         origem_evento_id = p_evento
    FROM jsonb_to_recordset(coalesce(p_alterados, '[]'::jsonb)) AS a(
      id UUID, grupo TEXT, descricao TEXT, unidade TEXT,
      quantidade NUMERIC, preco_unitario NUMERIC, valor_previsto NUMERIC, fornecedor TEXT
    )
   WHERE m.id = a.id AND m.obra_id = v_obra;

  DELETE FROM public.materiais m
   WHERE m.obra_id = v_obra
     AND m.id = ANY (coalesce(p_remover, '{}'::uuid[]))
     AND NOT m.comprado
     AND NOT EXISTS (SELECT 1 FROM public.gasto_materiais g WHERE g.material_id = m.id);
END;
$$;

/*
 * Aprova um gasto da Triagem com os dados revisados e liga os itens da lista que ele comprou.
 * SECURITY INVOKER (RLS do usuário). Itens de outra obra são recusados pela policy de gasto_materiais.
 */
CREATE FUNCTION public.aprovar_gasto(p_evento UUID, p_dados JSONB, p_itens UUID[])
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_obra UUID;
BEGIN
  UPDATE public.eventos_obra
     SET status = 'aprovado', dados_extraidos = p_dados
   WHERE id = p_evento AND tipo_evento = 'gasto' AND status = 'pendente_revisao'
  RETURNING obra_id INTO v_obra;

  IF v_obra IS NULL THEN
    RAISE EXCEPTION 'evento_indisponivel' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.gasto_materiais (evento_id, material_id)
  SELECT p_evento, item FROM unnest(coalesce(p_itens, '{}'::uuid[])) AS item
  ON CONFLICT DO NOTHING;

  UPDATE public.materiais SET comprado = true
   WHERE obra_id = v_obra AND id = ANY (coalesce(p_itens, '{}'::uuid[])) AND NOT comprado;
END;
$$;

REVOKE ALL ON FUNCTION
  public.materiais_touch(),
  public.gasto_material_valido(uuid, uuid),
  public.gasto_materiais_obra(uuid),
  public.aplicar_lista_materiais(uuid, jsonb, jsonb, uuid[]),
  public.aprovar_gasto(uuid, jsonb, uuid[])
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.gasto_material_valido(uuid, uuid),
  public.gasto_materiais_obra(uuid),
  public.aplicar_lista_materiais(uuid, jsonb, jsonb, uuid[]),
  public.aprovar_gasto(uuid, jsonb, uuid[])
TO authenticated;

-- ---------------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.materiais, public.gasto_materiais FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.materiais, public.gasto_materiais FROM authenticated;

GRANT INSERT (obra_id, chave, grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor, origem_evento_id)
  ON public.materiais TO authenticated;
GRANT UPDATE (grupo, descricao, unidade, quantidade, preco_unitario, valor_previsto, fornecedor, comprado, origem_evento_id)
  ON public.materiais TO authenticated;
GRANT DELETE ON public.materiais TO authenticated;

GRANT INSERT (evento_id, material_id) ON public.gasto_materiais TO authenticated;
GRANT DELETE ON public.gasto_materiais TO authenticated;

-- Upload de planilha pela interface: só propostas de lista, com id próprio.
-- `status` entra no GRANT porque o app o envia explicitamente; a policy só aceita 'pendente_revisao'.
GRANT INSERT (obra_id, whatsapp_message_id, remetente, tipo_midia, tipo_evento, status, dados_extraidos, texto_original_ou_transcricao)
  ON public.eventos_obra TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.materiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gasto_materiais ENABLE ROW LEVEL SECURITY;

CREATE POLICY materiais_select ON public.materiais FOR SELECT TO authenticated
  USING (public.is_obra_member(obra_id));
CREATE POLICY materiais_insert ON public.materiais FOR INSERT TO authenticated
  WITH CHECK (public.is_obra_member(obra_id));
CREATE POLICY materiais_update ON public.materiais FOR UPDATE TO authenticated
  USING (public.is_obra_member(obra_id)) WITH CHECK (public.is_obra_member(obra_id));
CREATE POLICY materiais_delete ON public.materiais FOR DELETE TO authenticated
  USING (public.is_obra_member(obra_id));

CREATE POLICY gasto_materiais_select ON public.gasto_materiais FOR SELECT TO authenticated
  USING (public.is_obra_member(public.gasto_materiais_obra(evento_id)));
CREATE POLICY gasto_materiais_insert ON public.gasto_materiais FOR INSERT TO authenticated
  WITH CHECK (public.gasto_material_valido(evento_id, material_id));
CREATE POLICY gasto_materiais_delete ON public.gasto_materiais FOR DELETE TO authenticated
  USING (public.is_obra_member(public.gasto_materiais_obra(evento_id)));

CREATE POLICY eventos_obra_insert_lista ON public.eventos_obra FOR INSERT TO authenticated
  WITH CHECK (
    public.is_obra_member(obra_id)
    AND tipo_evento = 'lista_materiais'
    AND status = 'pendente_revisao'
    AND concluido = false
    AND whatsapp_message_id LIKE 'app:%'
  );
