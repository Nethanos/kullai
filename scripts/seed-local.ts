/**
 * Popula o Supabase LOCAL com uma conta e uma obra de demonstração para explorar a interface.
 *
 *   npm run seed:local
 *
 * Recusa rodar se SUPABASE_URL não apontar para localhost. Idempotente: se a conta
 * demo já existir, não faz nada.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/db/database.types";
import { chaveMaterial } from "../src/lib/materiais/chave";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_EMAIL = "demo@obraplus.local";
const DEMO_PASSWORD = "obraplus123";

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const host = url === "" ? "" : new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`seed:local só roda contra o Supabase local (SUPABASE_URL atual: '${url}')`);
  }
  if (serviceKey === "") throw new Error("SUPABASE_SERVICE_ROLE_KEY ausente");

  const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: existing } = await db.from("profiles").select("id").eq("email", DEMO_EMAIL).limit(1);
  if (existing && existing.length > 0) {
    const { data: obra } = await db.from("obras").select("id").eq("nome", "Apartamento Pinheiros").limit(1).maybeSingle();
    if (obra) await seedMateriais(db, obra.id);
    console.log(`Conta demo já existe: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
    return;
  }

  const { data: created, error: userError } = await db.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { nome: "Conta demo" },
  });
  if (userError) throw userError;
  const userId = created.user.id;

  const { data: obra, error: obraError } = await db
    .from("obras")
    .insert({
      nome: "Apartamento Pinheiros",
      endereco: "Rua dos Pinheiros, 1000, ap. 52",
      orcamento_previsto: 180000,
      data_inicio: "2026-10-05",
      data_entrega_prevista: "2027-02-26",
      created_by: userId,
      whatsapp_group_jid: "120363000000000001@g.us",
      codigo_vinculo: null,
    })
    .select("id")
    .single();
  if (obraError) throw obraError;

  const { error: obra2Error } = await db
    .from("obras")
    .insert({ nome: "Casa de praia", endereco: "Ubatuba", orcamento_previsto: 60000, created_by: userId });
  if (obra2Error) throw obra2Error;

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const eventos: Database["public"]["Tables"]["eventos_obra"]["Insert"][] = [
    {
      created_at: hoursAgo(0.4),
      tipo_midia: "audio",
      tipo_evento: "pendencia",
      status: "pendente_revisao",
      remetente: "Carlos (empreiteiro)",
      dados_extraidos: {
        titulo: "Fechar o forro de gesso da sala",
        responsavel: "Gesseiro",
        prazo_data: "2026-12-11",
        trava_etapa: true,
        etapa_afetada: "Elétrica",
      },
      texto_original_ou_transcricao:
        "Pessoal, o gesseiro precisa fechar o forro da sala até sexta, senão o eletricista não consegue passar a fiação.",
    },
    {
      created_at: hoursAgo(2),
      tipo_midia: "imagem",
      tipo_evento: "gasto",
      status: "pendente_revisao",
      remetente: "Ana (arquiteta)",
      dados_extraidos: {
        descricao: "Cimento e areia",
        valor_total: 1250,
        categoria: "material",
        fornecedor_ou_recebedor: "Casa do Construtor",
        data_pagamento: "2026-12-06",
      },
      texto_original_ou_transcricao: "Comprovante de PIX de R$ 1.250,00 para Casa do Construtor.",
    },
    {
      created_at: hoursAgo(30),
      tipo_midia: "texto",
      tipo_evento: "pendencia",
      status: "aprovado",
      remetente: "Carlos (empreiteiro)",
      dados_extraidos: {
        titulo: "Impermeabilizar box do banheiro",
        responsavel: "Carlos",
        prazo_data: "2026-12-03",
        trava_etapa: true,
        etapa_afetada: "Revestimento",
      },
      texto_original_ou_transcricao: "Precisa impermeabilizar o box antes de assentar o revestimento.",
    },
    {
      created_at: hoursAgo(40),
      tipo_midia: "texto",
      tipo_evento: "pendencia",
      status: "aprovado",
      remetente: "Ana (arquiteta)",
      dados_extraidos: {
        titulo: "Escolher metais da cozinha",
        responsavel: "Proprietário",
        prazo_data: "2026-12-14",
        trava_etapa: false,
        etapa_afetada: null,
      },
      texto_original_ou_transcricao: "Precisamos da escolha dos metais da cozinha até dia 14.",
    },
    {
      created_at: hoursAgo(26),
      tipo_midia: "documento",
      tipo_evento: "gasto",
      status: "aprovado",
      remetente: "Ana (arquiteta)",
      dados_extraidos: {
        descricao: "Porcelanato 60x60",
        valor_total: 4380.9,
        categoria: "material",
        fornecedor_ou_recebedor: "Leroy Merlin",
        data_pagamento: "2026-12-05",
      },
      texto_original_ou_transcricao: "Nota fiscal do porcelanato.",
    },
    {
      created_at: hoursAgo(27),
      tipo_midia: "texto",
      tipo_evento: "gasto",
      status: "aprovado",
      remetente: "Carlos (empreiteiro)",
      dados_extraidos: {
        descricao: "Diária do eletricista",
        valor_total: 350,
        categoria: "mao_de_obra",
        fornecedor_ou_recebedor: "João Eletricista",
        data_pagamento: null,
      },
      texto_original_ou_transcricao: "Paguei a diária do João, 350.",
    },
    {
      created_at: hoursAgo(28),
      tipo_midia: "audio",
      tipo_evento: "diario",
      status: "aprovado",
      remetente: "Carlos (empreiteiro)",
      dados_extraidos: {
        ambiente: "Cozinha",
        avanco_realizado: "Assentamento do piso concluído e rodapé iniciado.",
        equipe_presente: "Carlos e ajudante",
      },
      texto_original_ou_transcricao: "Hoje terminamos o piso da cozinha e começamos o rodapé.",
    },
  ].map((evento, index) => ({ ...evento, obra_id: obra.id, whatsapp_message_id: `seed-${obra.id}-${index}` }));

  const { error: eventosError } = await db.from("eventos_obra").insert(eventos);
  if (eventosError) throw eventosError;
  await seedMateriais(db, obra.id);

  console.log(`Seed ok. Entre com ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

type Db = ReturnType<typeof createClient<Database>>;

/** Lista de materiais aprovada, uma nova versão da planilha na Triagem e um gasto com item sugerido. */
async function seedMateriais(db: Db, obraId: string): Promise<void> {
  const { count } = await db.from("materiais").select("id", { count: "exact", head: true }).eq("obra_id", obraId);
  if ((count ?? 0) > 0) return;

  const itens = [
    { grupo: "Revestimento", descricao: "Porcelanato 60x60 acetinado", unidade: "m²", quantidade: 38, preco_unitario: 109.9, fornecedor: "Leroy Merlin" },
    { grupo: "Revestimento", descricao: "Argamassa AC-III", unidade: "sc", quantidade: 20, preco_unitario: 42, fornecedor: null },
    { grupo: "Revestimento", descricao: "Rejunte acrílico cinza", unidade: "kg", quantidade: 6, preco_unitario: 24.5, fornecedor: null },
    { grupo: "Elétrica", descricao: "Cabo flexível 2,5mm", unidade: "m", quantidade: 200, preco_unitario: 2.6, fornecedor: null },
    { grupo: "Elétrica", descricao: "Disjuntor 20A", unidade: "un", quantidade: 6, preco_unitario: 18, fornecedor: null },
    { grupo: "Elétrica", descricao: "Tomada 10A branca", unidade: "un", quantidade: 14, preco_unitario: 12.9, fornecedor: null },
    { grupo: "Hidráulica", descricao: "Tubo PVC soldável 25mm", unidade: "br", quantidade: 12, preco_unitario: 21, fornecedor: null },
    { grupo: "Hidráulica", descricao: "Registro de gaveta 3/4", unidade: "un", quantidade: 3, preco_unitario: 64, fornecedor: null },
  ].map((item) => ({
    ...item,
    obra_id: obraId,
    chave: chaveMaterial(item),
    valor_previsto: Math.round(item.quantidade * item.preco_unitario * 100) / 100,
  }));
  const { data: materiais, error } = await db.from("materiais").insert(itens).select("id, descricao");
  if (error) throw error;
  const idDe = (descricao: string) => materiais.find((m) => m.descricao === descricao)?.id ?? "";

  // O porcelanato já foi comprado (gasto aprovado do seed).
  const { data: gasto } = await db
    .from("eventos_obra")
    .select("id")
    .eq("obra_id", obraId)
    .eq("tipo_evento", "gasto")
    .eq("status", "aprovado")
    .contains("dados_extraidos", { descricao: "Porcelanato 60x60" })
    .limit(1)
    .maybeSingle();
  if (gasto) {
    await db.from("gasto_materiais").insert({ evento_id: gasto.id, material_id: idDe("Porcelanato 60x60 acetinado") });
    await db.from("materiais").update({ comprado: true }).eq("id", idDe("Porcelanato 60x60 acetinado"));
  }

  const agora = Date.now();
  const { error: eventosError } = await db.from("eventos_obra").insert([
    {
      obra_id: obraId,
      whatsapp_message_id: `seed-${obraId}-lista-v2`,
      created_at: new Date(agora - 20 * 60_000).toISOString(),
      remetente: "Ana (arquiteta)",
      tipo_midia: "documento",
      tipo_evento: "lista_materiais",
      status: "pendente_revisao",
      texto_original_ou_transcricao: "Planilha: Materiais apto Pinheiros v2.xlsx (3 abas, 8 itens)\n\nAtualizei a lista com a cotação nova",
      dados_extraidos: {
        titulo: "Materiais apto Pinheiros v2",
        itens: [
          { grupo: "Revestimento", descricao: "Porcelanato 60x60 acetinado", unidade: "m²", quantidade: 38, preco_unitario: 109.9, valor_total: 4176.2, fornecedor: "Leroy Merlin" },
          { grupo: "Revestimento", descricao: "Argamassa AC-III", unidade: "sc", quantidade: 24, preco_unitario: 39.9, valor_total: 957.6, fornecedor: null },
          { grupo: "Revestimento", descricao: "Rejunte acrílico cinza", unidade: "kg", quantidade: 6, preco_unitario: 24.5, valor_total: 147, fornecedor: null },
          { grupo: "Elétrica", descricao: "Cabo flexível 2,5mm", unidade: "m", quantidade: 200, preco_unitario: 2.6, valor_total: 520, fornecedor: null },
          { grupo: "Elétrica", descricao: "Disjuntor 20A", unidade: "un", quantidade: 6, preco_unitario: 18, valor_total: 108, fornecedor: null },
          { grupo: "Elétrica", descricao: "Tomada 10A branca", unidade: "un", quantidade: 14, preco_unitario: 12.9, valor_total: 180.6, fornecedor: null },
          { grupo: "Elétrica", descricao: "Interruptor simples", unidade: "un", quantidade: 8, preco_unitario: 11.5, valor_total: 92, fornecedor: null },
          { grupo: "Hidráulica", descricao: "Tubo PVC soldável 25mm", unidade: "br", quantidade: 12, preco_unitario: 21, valor_total: 252, fornecedor: null },
        ],
      },
    },
    {
      obra_id: obraId,
      whatsapp_message_id: `seed-${obraId}-gasto-argamassa`,
      created_at: new Date(agora - 5 * 60_000).toISOString(),
      remetente: "Carlos (empreiteiro)",
      tipo_midia: "imagem",
      tipo_evento: "gasto",
      status: "pendente_revisao",
      texto_original_ou_transcricao: "Nota da Casa do Construtor: 20 sacos de argamassa AC-III, total R$ 798,00.",
      dados_extraidos: {
        descricao: "Argamassa AC-III, 20 sacos",
        valor_total: 798,
        categoria: "material",
        fornecedor_ou_recebedor: "Casa do Construtor",
        data_pagamento: "2026-12-06",
        itens_sugeridos: [idDe("Argamassa AC-III")],
      },
    },
  ]);
  if (eventosError) throw eventosError;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
