-- AI cost and quality report (read-only).
--
--   npm run ai:costs                                   (local database)
--   DATABASE_URL=... npm run ai:costs -- -v days=60 -v usd_brl=5.69
--
-- Variables: days (window, default 30), usd_brl (exchange rate, default 5.69).
-- Cost comes from ai_usage_costs (tokens reported by the API × ai_model_prices). Models without a
-- registered price show "sem preço": their cost must be read from the AI Studio bill.

\set ON_ERROR_STOP 1
\if :{?days}
\else
  \set days 30
\endif
\if :{?usd_brl}
\else
  \set usd_brl 5.69
\endif
\pset null '—'
\pset footer off

BEGIN READ ONLY;

\echo
\echo '== 1. Custo por obra (janela de' :days 'dias, R$ a' :usd_brl ')'
SELECT
  coalesce(p.name, '(obra removida)') AS obra,
  count(DISTINCT u.message_id) AS mensagens,
  count(*) AS chamadas,
  count(*) FILTER (WHERE NOT u.ok) AS rejeitadas,
  count(*) FILTER (WHERE u.cost_usd IS NULL) AS sem_preco,
  count(DISTINCT (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date) AS dias_com_uso,
  round(count(DISTINCT u.message_id)::numeric
        / greatest(count(DISTINCT (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date), 1), 1) AS msgs_por_dia,
  round(sum(u.cost_usd) * :usd_brl, 2) AS custo_brl,
  round(sum(u.cost_usd) * :usd_brl / nullif(count(DISTINCT u.message_id), 0), 4) AS brl_por_msg,
  -- Projection to 30 days at the observed pace (days with use only).
  round(sum(u.cost_usd) * :usd_brl * 30
        / greatest(count(DISTINCT (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date), 1), 2) AS brl_30_dias
FROM public.ai_usage_costs u
LEFT JOIN public.projects p ON p.id = u.project_id
WHERE u.created_at >= now() - make_interval(days => :days)
GROUP BY p.name
ORDER BY custo_brl DESC NULLS LAST;

\echo
\echo '== 2. Por operação e tipo de mídia (custo por chamada em R$)'
SELECT
  u.operation AS operacao,
  coalesce(u.media_type, '—') AS midia,
  count(*) AS chamadas,
  round(avg(u.input_tokens)) AS entrada_media,
  round(avg(u.audio_tokens)) AS audio_medio,
  round(avg(u.output_tokens)) AS saida_media,
  round(avg(u.thinking_tokens)) AS raciocinio_medio,
  round((avg(u.cost_usd) * :usd_brl)::numeric, 4) AS brl_medio,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY u.cost_usd::float8) * :usd_brl)::numeric, 4) AS brl_p50,
  round((percentile_cont(0.95) WITHIN GROUP (ORDER BY u.cost_usd::float8) * :usd_brl)::numeric, 4) AS brl_p95,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY u.latency_ms)) AS ms_p50,
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY u.latency_ms)) AS ms_p95
FROM public.ai_usage_costs u
WHERE u.created_at >= now() - make_interval(days => :days)
GROUP BY u.operation, u.media_type
ORDER BY chamadas DESC;

\echo
\echo '== 3. Tokens por modelo (para conferir com a fatura do AI Studio)'
SELECT
  u.model AS modelo,
  count(*) AS chamadas,
  sum(u.input_tokens) AS entrada,
  sum(u.cached_tokens) AS cache,
  sum(u.audio_tokens) AS audio,
  sum(u.output_tokens) AS saida,
  sum(u.thinking_tokens) AS raciocinio,
  CASE WHEN bool_and(u.cost_usd IS NOT NULL) THEN round(sum(u.cost_usd), 4)::text ELSE 'sem preço' END AS custo_usd
FROM public.ai_usage_costs u
WHERE u.created_at >= now() - make_interval(days => :days)
GROUP BY u.model
ORDER BY chamadas DESC;

\echo
\echo '== 4. Qualidade: quanto a Triagem corrige (eventos com a versão original da IA guardada)'
SELECT
  e.event_type AS tipo,
  count(*) FILTER (WHERE e.status = 'approved') AS aprovados,
  count(*) FILTER (WHERE e.status = 'approved' AND e.extracted_data IS DISTINCT FROM e.ai_extracted_data) AS editados,
  round(100.0 * count(*) FILTER (WHERE e.status = 'approved' AND e.extracted_data IS DISTINCT FROM e.ai_extracted_data)
        / nullif(count(*) FILTER (WHERE e.status = 'approved'), 0), 1) AS pct_editados,
  count(*) FILTER (WHERE e.status = 'discarded') AS descartados,
  count(*) FILTER (WHERE e.status = 'pending_review') AS na_triagem
FROM public.project_events e
WHERE e.ai_extracted_data IS NOT NULL
  AND e.created_at >= now() - make_interval(days => :days)
GROUP BY e.event_type
ORDER BY aprovados DESC;

\echo
\echo '== 5. Campos mais corrigidos na Triagem'
SELECT
  e.event_type AS tipo,
  k.key AS campo,
  count(*) AS correcoes
FROM public.project_events e
CROSS JOIN LATERAL jsonb_object_keys(e.extracted_data || e.ai_extracted_data) AS k(key)
WHERE e.status = 'approved'
  AND e.ai_extracted_data IS NOT NULL
  AND jsonb_typeof(e.extracted_data) = 'object'
  AND jsonb_typeof(e.ai_extracted_data) = 'object'
  AND e.extracted_data -> k.key IS DISTINCT FROM e.ai_extracted_data -> k.key
  AND e.created_at >= now() - make_interval(days => :days)
GROUP BY e.event_type, k.key
ORDER BY correcoes DESC
LIMIT 20;

COMMIT;
