/**
 * Populates the LOCAL Supabase with a demo account and project to explore the UI.
 *
 *   npm run seed:local
 *
 * Refuses to run if SUPABASE_URL does not point to localhost. Idempotent: if the demo
 * account already exists, it does nothing.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/db/database.types";
import { materialMatchKey } from "../src/lib/materials/match-key";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_EMAIL = "demo@obraplus.local";
const DEMO_PASSWORD = "obraplus123";

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const host = url === "" ? "" : new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`seed:local only runs against the local Supabase (current SUPABASE_URL: '${url}')`);
  }
  if (serviceKey === "") throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");

  const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: existing } = await db.from("profiles").select("id").eq("email", DEMO_EMAIL).limit(1);
  if (existing && existing.length > 0) {
    const { data: project } = await db.from("projects").select("id").eq("name", "Apartamento Pinheiros").limit(1).maybeSingle();
    if (project) await seedMaterials(db, project.id);
    console.log(`Demo account already exists: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
    return;
  }

  const { data: created, error: userError } = await db.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { name: "Conta demo" },
  });
  if (userError) throw userError;
  const userId = created.user.id;

  const { data: project, error: projectError } = await db
    .from("projects")
    .insert({
      name: "Apartamento Pinheiros",
      address: "Rua dos Pinheiros, 1000, ap. 52",
      planned_budget: 180000,
      start_date: "2026-10-05",
      expected_end_date: "2027-02-26",
      created_by: userId,
      whatsapp_group_jid: "120363000000000001@g.us",
      link_code: null,
    })
    .select("id")
    .single();
  if (projectError) throw projectError;

  const { error: project2Error } = await db
    .from("projects")
    .insert({ name: "Casa de praia", address: "Ubatuba", planned_budget: 60000, created_by: userId });
  if (project2Error) throw project2Error;

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const events: Database["public"]["Tables"]["project_events"]["Insert"][] = [
    {
      created_at: hoursAgo(0.4),
      media_type: "audio",
      event_type: "task",
      status: "pending_review",
      sender: "Carlos (empreiteiro)",
      extracted_data: {
        title: "Fechar o forro de gesso da sala",
        assignee: "Gesseiro",
        due_date: "2026-12-11",
        blocks_stage: true,
        affected_stage: "Elétrica",
      },
      original_text:
        "Pessoal, o gesseiro precisa fechar o forro da sala até sexta, senão o eletricista não consegue passar a fiação.",
    },
    {
      created_at: hoursAgo(2),
      media_type: "image",
      event_type: "expense",
      status: "pending_review",
      sender: "Ana (arquiteta)",
      extracted_data: {
        description: "Cimento e areia",
        total_amount: 1250,
        category: "material",
        payee: "Casa do Construtor",
        paid_on: "2026-12-06",
      },
      original_text: "Comprovante de PIX de R$ 1.250,00 para Casa do Construtor.",
    },
    {
      created_at: hoursAgo(30),
      media_type: "text",
      event_type: "task",
      status: "approved",
      sender: "Carlos (empreiteiro)",
      extracted_data: {
        title: "Impermeabilizar box do banheiro",
        assignee: "Carlos",
        due_date: "2026-12-03",
        blocks_stage: true,
        affected_stage: "Revestimento",
      },
      original_text: "Precisa impermeabilizar o box antes de assentar o revestimento.",
    },
    {
      created_at: hoursAgo(40),
      media_type: "text",
      event_type: "task",
      status: "approved",
      sender: "Ana (arquiteta)",
      extracted_data: {
        title: "Escolher metais da cozinha",
        assignee: "Proprietário",
        due_date: "2026-12-14",
        blocks_stage: false,
        affected_stage: null,
      },
      original_text: "Precisamos da escolha dos metais da cozinha até dia 14.",
    },
    {
      created_at: hoursAgo(26),
      media_type: "document",
      event_type: "expense",
      status: "approved",
      sender: "Ana (arquiteta)",
      extracted_data: {
        description: "Porcelanato 60x60",
        total_amount: 4380.9,
        category: "material",
        payee: "Leroy Merlin",
        paid_on: "2026-12-05",
      },
      original_text: "Nota fiscal do porcelanato.",
    },
    {
      created_at: hoursAgo(27),
      media_type: "text",
      event_type: "expense",
      status: "approved",
      sender: "Carlos (empreiteiro)",
      extracted_data: {
        description: "Diária do eletricista",
        total_amount: 350,
        category: "labor",
        payee: "João Eletricista",
        paid_on: null,
      },
      original_text: "Paguei a diária do João, 350.",
    },
    {
      created_at: hoursAgo(28),
      media_type: "audio",
      event_type: "daily_log",
      status: "approved",
      sender: "Carlos (empreiteiro)",
      extracted_data: {
        area: "Cozinha",
        progress: "Assentamento do piso concluído e rodapé iniciado.",
        crew: "Carlos e ajudante",
      },
      original_text: "Hoje terminamos o piso da cozinha e começamos o rodapé.",
    },
  ].map((event, index) => ({ ...event, project_id: project.id, whatsapp_message_id: `seed-${project.id}-${index}` }));

  const { error: eventsError } = await db.from("project_events").insert(events);
  if (eventsError) throw eventsError;
  await seedMaterials(db, project.id);

  console.log(`Seed ok. Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

type Db = ReturnType<typeof createClient<Database>>;

/** Approved materials list, a new spreadsheet version in Triage and an expense with a suggested item. */
async function seedMaterials(db: Db, projectId: string): Promise<void> {
  const { count } = await db.from("materials").select("id", { count: "exact", head: true }).eq("project_id", projectId);
  if ((count ?? 0) > 0) return;

  const items = [
    { section: "Revestimento", description: "Porcelanato 60x60 acetinado", unit: "m²", quantity: 38, unit_price: 109.9, supplier: "Leroy Merlin" },
    { section: "Revestimento", description: "Argamassa AC-III", unit: "sc", quantity: 20, unit_price: 42, supplier: null },
    { section: "Revestimento", description: "Rejunte acrílico cinza", unit: "kg", quantity: 6, unit_price: 24.5, supplier: null },
    { section: "Elétrica", description: "Cabo flexível 2,5mm", unit: "m", quantity: 200, unit_price: 2.6, supplier: null },
    { section: "Elétrica", description: "Disjuntor 20A", unit: "un", quantity: 6, unit_price: 18, supplier: null },
    { section: "Elétrica", description: "Tomada 10A branca", unit: "un", quantity: 14, unit_price: 12.9, supplier: null },
    { section: "Hidráulica", description: "Tubo PVC soldável 25mm", unit: "br", quantity: 12, unit_price: 21, supplier: null },
    { section: "Hidráulica", description: "Registro de gaveta 3/4", unit: "un", quantity: 3, unit_price: 64, supplier: null },
  ].map((item) => ({
    ...item,
    project_id: projectId,
    match_key: materialMatchKey(item),
    planned_amount: Math.round(item.quantity * item.unit_price * 100) / 100,
  }));
  const { data: materials, error } = await db.from("materials").insert(items).select("id, description");
  if (error) throw error;
  const idOf = (description: string) => materials.find((m) => m.description === description)?.id ?? "";

  // The porcelain tile was already purchased (approved expense from the seed).
  const { data: expense } = await db
    .from("project_events")
    .select("id")
    .eq("project_id", projectId)
    .eq("event_type", "expense")
    .eq("status", "approved")
    .contains("extracted_data", { description: "Porcelanato 60x60" })
    .limit(1)
    .maybeSingle();
  if (expense) {
    await db.from("expense_materials").insert({ event_id: expense.id, material_id: idOf("Porcelanato 60x60 acetinado") });
    await db.from("materials").update({ purchased: true }).eq("id", idOf("Porcelanato 60x60 acetinado"));
  }

  const now = Date.now();
  const { error: eventsError } = await db.from("project_events").insert([
    {
      project_id: projectId,
      whatsapp_message_id: `seed-${projectId}-list-v2`,
      created_at: new Date(now - 20 * 60_000).toISOString(),
      sender: "Ana (arquiteta)",
      media_type: "document",
      event_type: "materials_list",
      status: "pending_review",
      original_text: "Planilha: Materiais apto Pinheiros v2.xlsx (3 abas, 8 itens)\n\nAtualizei a lista com a cotação nova",
      extracted_data: {
        title: "Materiais apto Pinheiros v2",
        items: [
          { section: "Revestimento", description: "Porcelanato 60x60 acetinado", unit: "m²", quantity: 38, unit_price: 109.9, total_amount: 4176.2, supplier: "Leroy Merlin" },
          { section: "Revestimento", description: "Argamassa AC-III", unit: "sc", quantity: 24, unit_price: 39.9, total_amount: 957.6, supplier: null },
          { section: "Revestimento", description: "Rejunte acrílico cinza", unit: "kg", quantity: 6, unit_price: 24.5, total_amount: 147, supplier: null },
          { section: "Elétrica", description: "Cabo flexível 2,5mm", unit: "m", quantity: 200, unit_price: 2.6, total_amount: 520, supplier: null },
          { section: "Elétrica", description: "Disjuntor 20A", unit: "un", quantity: 6, unit_price: 18, total_amount: 108, supplier: null },
          { section: "Elétrica", description: "Tomada 10A branca", unit: "un", quantity: 14, unit_price: 12.9, total_amount: 180.6, supplier: null },
          { section: "Elétrica", description: "Interruptor simples", unit: "un", quantity: 8, unit_price: 11.5, total_amount: 92, supplier: null },
          { section: "Hidráulica", description: "Tubo PVC soldável 25mm", unit: "br", quantity: 12, unit_price: 21, total_amount: 252, supplier: null },
        ],
      },
    },
    {
      project_id: projectId,
      whatsapp_message_id: `seed-${projectId}-expense-mortar`,
      created_at: new Date(now - 5 * 60_000).toISOString(),
      sender: "Carlos (empreiteiro)",
      media_type: "image",
      event_type: "expense",
      status: "pending_review",
      original_text: "Nota da Casa do Construtor: 20 sacos de argamassa AC-III, total R$ 798,00.",
      extracted_data: {
        description: "Argamassa AC-III, 20 sacos",
        total_amount: 798,
        category: "material",
        payee: "Casa do Construtor",
        paid_on: "2026-12-06",
        suggested_material_ids: [idOf("Argamassa AC-III")],
      },
    },
  ]);
  if (eventsError) throw eventsError;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
