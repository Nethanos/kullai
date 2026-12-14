/**
 * Billing rules (supabase/migrations/008_billing.sql) against a real Postgres (PGlite),
 * with small stand-ins for what only Supabase provides (auth schema, roles, storage).
 * Run: npm run test:billing
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../supabase/migrations", import.meta.url));
const db = new PGlite();
const stubs = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid);
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array(name, '/') $$;
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;`;
await db.exec(stubs);
for (const f of readdirSync(dir).sort()) {
  try { await db.exec(readFileSync(`${dir}/${f}`, "utf8")); }
  catch (e) { console.log("FAIL ", f, e.message); process.exit(1); }
}

const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", C = "00000000-0000-0000-0000-00000000000c";
for (const [id, e] of [[A, "a@x"], [B, "b@x"], [C, "c@x"]]) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, e]);
const as = (u) => db.exec(`select set_config('request.jwt.claim.sub', '${u ?? ""}', false)`);
let fails = 0;
const check = (name, cond, extra = "") => { console.log(cond ? "  ✓" : "  ✗", name, cond ? "" : extra); if (!cond) fails++; };
const create = async (name) => { try { const r = await db.query("insert into public.projects (name) values ($1) returning id", [name]); return { id: r.rows[0].id }; } catch (e) { return { err: e.message }; } };
const setStatus = async (id, s) => { try { await db.query("update public.projects set status=$2 where id=$1", [id, s]); return { ok: true }; } catch (e) { return { err: e.message }; } };
const overview = async () => (await db.query("select public.billing_overview() as o")).rows[0].o;
const access = async (p) => (await db.query("select public.project_access($1) as a", [p])).rows[0].a;
const acct = (sql, params = []) => db.query(`update public.billing_accounts set ${sql} where user_id = '${A}'`, params);

console.log("\nconta criada no cadastro");
const row = (await db.query("select trial_ends_at - trial_started_at as d from public.billing_accounts where user_id=$1", [A])).rows[0];
check("teste de 14 dias criado com o perfil", row && String(row.d) === "14 days", JSON.stringify(row));

console.log("\nteste: até 5 obras");
await as(A);
const ids = [];
for (let i = 1; i <= 5; i++) ids.push((await create("Obra " + i)).id);
check("cria 5 obras", ids.every(Boolean));
let r = await create("Obra 6");
check("6ª obra barrada", r.err?.includes("kullai:plan_limit"), JSON.stringify(r));
let o = await overview();
check("overview: trial, 5/5", o.state === "trial" && o.project_limit === 5 && o.active_projects === 5 && o.block_reason === null, JSON.stringify(o));

console.log("\narquivar não libera vaga no ciclo");
await setStatus(ids[4], "archived");
r = await create("Obra 6");
check("criar depois de arquivar continua barrado", r.err?.includes("kullai:plan_limit"), JSON.stringify(r));
r = await setStatus(ids[4], "active");
check("reativar a obra arquivada no mesmo ciclo é livre", r.ok, JSON.stringify(r));

console.log("\nacesso de membro e de quem não é membro");
await db.query("insert into public.project_members (project_id, user_id, role) values ($1, $2, 'member')", [ids[0], B]);
await as(B); let a = await access(ids[0]);
check("membro vê can_write e is_owner=false", a.can_write === true && a.is_owner === false, JSON.stringify(a));
await as(C); a = await access(ids[0]);
check("não membro recebe null", a === null, JSON.stringify(a));
await as(""); a = await access(ids[0]);
check("service role (sem usuário) consulta", a?.can_write === true, JSON.stringify(a));

console.log("\nteste acabou sem assinatura");
await as(A);
await acct("trial_started_at = now() - interval '20 days', trial_ends_at = now() - interval '6 days'");
o = await overview();
check("estado trial_ended, só leitura", o.state === "trial_ended" && o.block_reason === "trial_ended", JSON.stringify(o));
r = await create("Obra 7");
check("criar barrado com billing_inactive", r.err?.includes("kullai:billing_inactive"), JSON.stringify(r));
r = await setStatus(ids[1], "archived");
check("arquivar continua permitido", r.ok, JSON.stringify(r));
a = await access(ids[0]);
check("project_access: só leitura (trial_ended)", a.can_write === false && a.reason === "trial_ended" && a.is_owner === true, JSON.stringify(a));

console.log("\nassinatura ativa no plano Uma obra com 4 obras ativas");
await acct("plan='uma_obra', subscription_status='active', current_period_start=now() + interval '1 second', current_period_end=now() + interval '30 days'");
o = await overview();
check("over_limit (4 ativas, limite 1)", o.state === "subscribed" && o.project_limit === 1 && o.block_reason === "over_limit", JSON.stringify(o));
for (const id of [ids[2], ids[3], ids[4]]) await setStatus(id, "archived");
o = await overview();
check("arquivando até 1 ativa, volta a editar", o.active_projects === 1 && o.block_reason === null, JSON.stringify(o));
r = await create("Obra 8");
check("2ª obra no Uma obra barrada", r.err?.includes("kullai:plan_limit"), JSON.stringify(r));

console.log("\nupgrade para Profissional");
await acct("plan='profissional'");
r = await create("Obra 8");
check("cria no Profissional", !!r.id, JSON.stringify(r));

console.log("\npagamento pendente e cancelada");
await acct("subscription_status='past_due'");
o = await overview();
check("past_due → payment_pending, só leitura", o.state === "payment_pending" && o.block_reason === "payment_pending", JSON.stringify(o));
await acct("subscription_status='canceled'");
o = await overview();
check("canceled → só leitura", o.block_reason === "canceled", JSON.stringify(o));

console.log("\nteste ainda vale e checkout abandonado (incomplete)");
await acct("trial_ends_at = now() + interval '3 days', subscription_status='incomplete', plan='uma_obra'");
o = await overview();
check("teste vigente vence o incomplete", o.state === "trial", JSON.stringify(o));

console.log("\nRLS: usuário só lê a própria conta e não escreve");
await db.exec("grant usage on schema public to authenticated; grant select on public.billing_accounts to authenticated;");
await as(B); await db.exec("set role authenticated");
const rows = (await db.query("select user_id from public.billing_accounts")).rows;
check("B vê só a própria linha", rows.length === 1 && rows[0].user_id === B, JSON.stringify(rows));
let denied = false; try { await db.query("update public.billing_accounts set plan='profissional'"); } catch { denied = true; }
check("B não consegue alterar o plano", denied);
await db.exec("reset role");

console.log(fails ? `\n${fails} falha(s)` : "\ntodos os cenários passaram");
process.exit(fails ? 1 : 0);
