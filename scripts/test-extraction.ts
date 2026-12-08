/**
 * Teste automatizado do contrato de extração.
 *
 *   npm run test:extraction
 *
 * Suíte offline (sempre executa): valida o schema Zod da saída da IA, a paridade
 * com o `responseSchema` enviado ao Gemini e o parser/filtros do webhook.
 *
 * Suíte live (só com `--live`, ou `npm run test:live`): chama o Gemini de verdade
 * (ruído, gargalo com data relativa, gasto, gasto ligado a item da lista e lista de
 * materiais) e valida a saída. Custa dinheiro: ~8 chamadas por execução, por isso
 * nunca roda sozinha, nem quando há GEMINI_API_KEY no `.env.local`. Com
 * `--require-live`, a ausência da chave faz o script falhar.
 *
 * Sai com código 1 se qualquer verificação falhar.
 */
import { existsSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { GoogleGenAI, type Schema } from "@google/genai";
import { z } from "zod";
import { getGeminiEnv } from "../src/env";
import { parseMessagesUpsert } from "../src/lib/evolution/schema";
import { extractEvent } from "../src/lib/extraction/extract";
import { MAX_CANDIDATOS, candidatosParaGasto, palavrasChave, sugerirItensDoGasto } from "../src/lib/extraction/itens-gasto";
import {
  CATEGORIAS_GASTO,
  DiarioSchema,
  EventoIAObjectSchema,
  EventoIASchema,
  ExtractionObjectSchema,
  ExtractionSchema,
  MAX_EVENTOS_POR_MENSAGEM,
  GastoIASchema,
  ItemListaSchema,
  ListaMateriaisIASchema,
  PendenciaSchema,
  TIPOS_EVENTO,
  geminiEventoSchema,
  geminiItemListaSchema,
  geminiListaResponseSchema,
  geminiResponseSchema,
  toEventoExtraido,
  toEventosExtraidos,
  type Extraction,
  type ItemLista,
} from "../src/lib/extraction/schema";
import { DocxError, docxParaTexto } from "../src/lib/documentos/docx";
import { caminhoDocumento, deveGuardar, extensaoDoArquivo, limparNomeArquivo } from "../src/lib/documentos/guardar";
import { parseDecimalInput } from "../src/lib/format";
import { tipoDocumento } from "../src/lib/materiais/arquivo";
import { chaveMaterial } from "../src/lib/materiais/chave";
import {
  aplicacaoCompleta,
  aplicacaoSelecionada,
  diffLista,
  selecaoAlterado,
  selecaoNovo,
  selecaoRemovido,
  type MaterialAtual,
} from "../src/lib/materiais/diff";
import { extractGoogleSheetsId } from "../src/lib/materiais/google-sheets";
import { resumirMateriais } from "../src/lib/materiais/resumo";
import { extractCodigoVinculo } from "../src/lib/obras/codigo";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// ---------------------------------------------------------------------------
// Mini runner
// ---------------------------------------------------------------------------

type Outcome = { suite: string; name: string; status: "pass" | "fail" | "skip"; detail?: string };
const outcomes: Outcome[] = [];

class AssertionError extends Error {}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new AssertionError(message);
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  assert(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${label}: esperado ${JSON.stringify(expected)}, recebido ${JSON.stringify(actual)}`,
  );
}

async function test(suite: string, name: string, fn: () => void | Promise<void>): Promise<void> {
  const started = performance.now();
  try {
    await fn();
    const ms = Math.round(performance.now() - started);
    outcomes.push({ suite, name, status: "pass", detail: `${ms}ms` });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    outcomes.push({ suite, name, status: "fail", detail });
  }
}

function skip(suite: string, name: string, reason: string): void {
  outcomes.push({ suite, name, status: "skip", detail: reason });
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const validPendencia = {
  tipo_evento: "pendencia",
  pendencia: {
    titulo: "Fechar o forro de gesso",
    responsavel: "Gesseiro",
    prazo_data: "2026-12-11",
    trava_etapa: true,
    etapa_afetada: "Elétrica",
  },
  gasto: null,
  diario: null,
  lista_materiais: null,
};

const validGasto = {
  tipo_evento: "gasto",
  pendencia: null,
  gasto: {
    descricao: "Cimento e areia",
    valor_total: 1250,
    categoria: "material",
    fornecedor_ou_recebedor: "Casa do Construtor",
    data_pagamento: null,
  },
  diario: null,
  lista_materiais: null,
};

const validDiario = {
  tipo_evento: "diario",
  pendencia: null,
  gasto: null,
  diario: { ambiente: "Cozinha", avanco_realizado: "Piso assentado", equipe_presente: "" },
  lista_materiais: null,
};

/** Saída da IA para uma mensagem com os eventos dados (nenhum = nada acionável). */
const msg = (...eventos: object[]) => ({ transcricao_ou_resumo: "Mensagem de teste.", eventos });

const item = (overrides: Partial<ItemLista> = {}): ItemLista => ({
  grupo: "Elétrica",
  descricao: "Cabo flexível 2,5mm",
  unidade: "m",
  quantidade: 100,
  preco_unitario: 2.5,
  valor_total: 250,
  fornecedor: null,
  ...overrides,
});

const validLista = {
  tipo_evento: "lista_materiais",
  pendencia: null,
  gasto: null,
  diario: null,
  lista_materiais: {
    titulo: "Materiais elétrica",
    itens: [
      item(),
      // Total vazio na planilha: calculado por quantidade × unitário.
      { ...item({ descricao: "Disjuntor 20A", unidade: "un", quantidade: 4, preco_unitario: 18 }), valor_total: "" },
    ],
  },
};

/** Zip mínimo para testar a leitura do .docx sem dependências (CRC não é verificado pelo leitor). */
function zip(entradas: Record<string, string>, comprimir: boolean): Uint8Array {
  const partes: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;
  for (const [nome, conteudo] of Object.entries(entradas)) {
    const dados = Buffer.from(conteudo, "utf8");
    const corpo = comprimir ? deflateRawSync(dados) : dados;
    const nomeBytes = Buffer.from(nome, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(comprimir ? 8 : 0, 8);
    local.writeUInt32LE(corpo.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(comprimir ? 8 : 0, 10);
    central.writeUInt32LE(corpo.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    partes.push(local, nomeBytes, corpo);
    centrais.push(central, nomeBytes);
    offset += 30 + nomeBytes.length + corpo.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(Object.keys(entradas).length, 8);
  fim.writeUInt16LE(Object.keys(entradas).length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...partes, diretorio, fim]));
}

const DOCUMENTO_XML = [
  '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="w"><w:body>',
  "<w:p><w:r><w:t>Ata da reunião &amp; obra (caf&#233;)</w:t></w:r></w:p>",
  '<w:p><w:r><w:t xml:space="preserve">Comprar </w:t></w:r><w:r><w:t>rejunte</w:t><w:tab/><w:t>cinza</w:t></w:r></w:p>',
  "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Qtd</w:t></w:r></w:p></w:tc></w:tr>",
  "<w:tr><w:tc><w:p><w:r><w:t>Rejunte</w:t></w:r></w:p><w:p><w:r><w:t>cinza</w:t></w:r></w:p></w:tc>",
  "<w:tc><w:p><w:r><w:t>6 kg</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/></w:body></w:document>",
].join("\n");

function material(overrides: Partial<MaterialAtual> & { descricao: string }): MaterialAtual {
  const base = {
    id: overrides.id ?? `id-${overrides.descricao}`,
    grupo: "Elétrica",
    unidade: "m",
    quantidade: 100,
    preco_unitario: 2.5,
    valor_previsto: 250,
    fornecedor: null,
    comprado: false,
    ligado_a_gasto: false,
    ...overrides,
  };
  return { ...base, chave: chaveMaterial(base) };
}

const GROUP = "120363000000000000@g.us";

function upsert(message: Record<string, unknown>, key: Partial<{ remoteJid: string; fromMe: boolean }> = {}) {
  return {
    event: "messages.upsert",
    instance: "obra",
    data: {
      key: { remoteJid: GROUP, fromMe: false, id: "3EB0ABC123", participant: "5511999999999@s.whatsapp.net", ...key },
      pushName: "Carlos Pedreiro",
      message,
    },
  };
}

// ---------------------------------------------------------------------------
// Suíte offline
// ---------------------------------------------------------------------------

function geminiProperties(schema: Schema): Record<string, Schema> {
  return schema.properties ?? {};
}

async function offlineSuite(): Promise<void> {
  const suite = "offline";

  await test(suite, "aceita evento válido de cada tipo e mensagem com vários ou nenhum evento", () => {
    for (const fixture of [validPendencia, validGasto, validDiario, validLista]) {
      const parsed = EventoIASchema.safeParse(fixture);
      assert(parsed.success, `${fixture.tipo_evento} deveria ser válido: ${parsed.error?.message ?? ""}`);
    }
    assertEqual(ExtractionSchema.parse(msg(validGasto, validPendencia)).eventos.length, 2, "dois eventos");
    assertEqual(ExtractionSchema.parse(msg()).eventos, [], "nenhum evento");
    assert(!ExtractionSchema.safeParse({ eventos: [] }).success, "transcrição obrigatória");
  });

  await test(suite, "normaliza datetime ISO para YYYY-MM-DD e vazio para null", () => {
    const parsed = EventoIASchema.parse({
      ...validPendencia,
      pendencia: { ...validPendencia.pendencia, prazo_data: "2026-12-11T00:00:00.000Z", etapa_afetada: "  " },
    });
    assertEqual(parsed.pendencia?.prazo_data, "2026-12-11", "prazo_data");
    assertEqual(parsed.pendencia?.etapa_afetada, null, "etapa_afetada");
    assertEqual(EventoIASchema.parse(validDiario).diario?.equipe_presente, null, "equipe_presente");
  });

  await test(suite, "rejeita tipo_evento sem o objeto correspondente", () => {
    assert(!EventoIASchema.safeParse({ ...validGasto, gasto: null }).success, "gasto null deveria falhar");
    assert(!EventoIASchema.safeParse({ ...validPendencia, pendencia: null }).success, "pendencia null deveria falhar");
    assert(!ExtractionSchema.safeParse(msg(validDiario, { ...validGasto, gasto: null })).success, "um evento inválido invalida a mensagem");
  });

  await test(suite, "rejeita categoria, valor, data e tipo inválidos", () => {
    const comGasto = (gasto: Record<string, unknown>) => ({ ...validGasto, gasto: { ...validGasto.gasto, ...gasto } });
    assert(!EventoIASchema.safeParse(comGasto({ categoria: "ferramenta" })).success, "categoria inválida");
    assert(!EventoIASchema.safeParse(comGasto({ valor_total: "1.250,00" })).success, "valor como string");
    assert(!EventoIASchema.safeParse(comGasto({ valor_total: -10 })).success, "valor negativo");
    assert(!EventoIASchema.safeParse(comGasto({ data_pagamento: "11/12/2026" })).success, "data dd/mm/aaaa");
    assert(!EventoIASchema.safeParse({ ...validDiario, tipo_evento: "ignorar" }).success, "ignorar não é tipo de evento");
  });

  await test(suite, "toEventosExtraidos: um por assunto, na ordem, reduzidos ao sub-objeto e limitados", () => {
    assertEqual(toEventosExtraidos(ExtractionSchema.parse(msg())), [], "nada acionável");
    const eventos = toEventosExtraidos(ExtractionSchema.parse(msg(validGasto, validPendencia)));
    assertEqual(eventos.map((evento) => evento.tipo_evento), ["gasto", "pendencia"], "ordem");
    assertEqual(eventos[0]?.tipo_evento === "gasto" ? eventos[0].dados.valor_total : null, 1250, "valor");
    const muitos = ExtractionSchema.parse(msg(...Array.from({ length: MAX_EVENTOS_POR_MENSAGEM + 2 }, () => validDiario)));
    assertEqual(toEventosExtraidos(muitos).length, MAX_EVENTOS_POR_MENSAGEM, "limite por mensagem");
    const comListaVazia = msg(validDiario, { ...validLista, lista_materiais: { titulo: "Pagamentos", itens: [] } });
    assertEqual(toEventosExtraidos(ExtractionSchema.parse(comListaVazia)).map((e) => e.tipo_evento), ["diario"], "lista vazia sai");
  });

  await test(suite, "responseSchema do Gemini tem paridade com o Zod", () => {
    const root = geminiProperties(geminiResponseSchema);
    assertEqual(Object.keys(root).sort(), Object.keys(ExtractionObjectSchema.shape).sort(), "campos raiz");
    assertEqual([...(geminiResponseSchema.required ?? [])].sort(), Object.keys(root).sort(), "required raiz");
    assertEqual(root.eventos?.items, geminiEventoSchema, "eventos usa o schema de evento");
    assertEqual(root.eventos?.maxItems, String(MAX_EVENTOS_POR_MENSAGEM), "limite de eventos");

    const evento = geminiProperties(geminiEventoSchema);
    assertEqual(Object.keys(evento).sort(), Object.keys(EventoIAObjectSchema.shape).sort(), "campos do evento");
    assertEqual([...(geminiEventoSchema.required ?? [])].sort(), Object.keys(evento).sort(), "required do evento");
    assertEqual(evento.tipo_evento?.enum, [...TIPOS_EVENTO], "enum tipo_evento");

    const nested = {
      pendencia: PendenciaSchema,
      gasto: GastoIASchema,
      diario: DiarioSchema,
      lista_materiais: ListaMateriaisIASchema,
    } as const;
    for (const [key, zodSchema] of Object.entries(nested)) {
      const gemini = evento[key];
      assert(gemini !== undefined, `campo ${key} ausente no responseSchema`);
      assert(gemini.nullable === true, `${key} deveria ser nullable`);
      const props = geminiProperties(gemini);
      assertEqual(Object.keys(props).sort(), Object.keys(zodSchema.shape).sort(), `campos de ${key}`);
      assertEqual([...(gemini.required ?? [])].sort(), Object.keys(props).sort(), `required de ${key}`);
    }
    assertEqual(geminiProperties(evento.gasto ?? {}).categoria?.enum, [...CATEGORIAS_GASTO], "enum categoria");

    const itemProps = geminiProperties(geminiItemListaSchema);
    assertEqual(Object.keys(itemProps).sort(), Object.keys(ItemListaSchema.shape).sort(), "campos do item da lista");
    assertEqual([...(geminiItemListaSchema.required ?? [])].sort(), Object.keys(itemProps).sort(), "required do item");
    assertEqual(geminiProperties(evento.lista_materiais ?? {}).itens?.items, geminiItemListaSchema, "itens da lista no classificador");
    assertEqual(geminiProperties(geminiListaResponseSchema).itens?.items, geminiItemListaSchema, "itens no extrator de planilha");
    assertEqual(geminiListaResponseSchema.nullable, false, "extrator de planilha não é nullable");
  });

  await test(suite, "lista: calcula total por quantidade × unitário e descarta lista vazia", () => {
    const evento = toEventoExtraido(EventoIASchema.parse(validLista));
    assert(evento?.tipo_evento === "lista_materiais", "deveria virar lista_materiais");
    assertEqual(evento.dados.itens.map((i) => i.valor_total), [250, 72], "totais");
    const vazia = { ...validLista, lista_materiais: { titulo: "Pagamentos", itens: [] } };
    assertEqual(toEventoExtraido(EventoIASchema.parse(vazia)), null, "lista vazia");
    assert(!EventoIASchema.safeParse({ ...validLista, lista_materiais: null }).success, "lista null deveria falhar");
  });

  await test(suite, "gasto sai da classificação sem itens sugeridos (sugestão é à parte)", () => {
    const evento = toEventoExtraido(EventoIASchema.parse(validGasto));
    assert(evento?.tipo_evento === "gasto", "gasto");
    assertEqual(evento.dados.itens_sugeridos, [], "itens_sugeridos");
  });

  await test(suite, "itens do gasto: palavras-chave sem acento, plural e palavras vazias", () => {
    assertEqual([...palavrasChave("Caixas de Passagem 4x2 com Tubos")], ["caixa", "passagem", "4x2", "tubo"], "palavras");
    assertEqual([...palavrasChave("Metais e Conexões")], ["metal", "conexao"], "plural irregular");
    assertEqual([...palavrasChave("Cabo flexível 2,5mm 20A")], ["cabo", "flexivel", "2,5", "20"], "medida separada da unidade");
    assertEqual([...palavrasChave("Cabo 2,5 mm²")], ["cabo", "2,5"], "mm² como na lista");
  });

  await test(suite, "itens do gasto: candidatos só com palavra em comum, mais parecidos primeiro", () => {
    const itens = [
      { id: "cabo", descricao: "Cabo flexível 2,5mm", quantidade: 100, unidade: "m" },
      { id: "porc", descricao: "Porcelanato 60x60 acetinado", quantidade: 38, unidade: "m²" },
      { id: "porc2", descricao: "Porcelanato 90x90 polido", quantidade: 12, unidade: "m²" },
      { id: "arg", descricao: "Argamassa AC-III", quantidade: 20, unidade: "sc" },
    ];
    assertEqual(candidatosParaGasto("Porcelanato 60x60 na Leroy", itens).map((i) => i.id), ["porc", "porc2"], "medida pesa mais");
    assertEqual(candidatosParaGasto("Mão de obra do eletricista", itens), [], "sem candidato: não chama a IA");
    assertEqual(candidatosParaGasto("Pagamento", itens), [], "só palavra vazia");
    const muitos = Array.from({ length: 50 }, (_, i) => ({ ...itens[0], id: `c${i}` }));
    assertEqual(candidatosParaGasto("cabo", muitos).length, MAX_CANDIDATOS, "limite de candidatos");
  });

  await test(suite, "chave do item: ignora acento, caixa, espaços e sinônimos de unidade", () => {
    assertEqual(
      chaveMaterial({ grupo: " Elétrica ", descricao: "Cabo  Flexível 2,5mm", unidade: "Metros" }),
      chaveMaterial({ grupo: "eletrica", descricao: "cabo flexivel 2,5mm", unidade: "m" }),
      "equivalentes",
    );
    assertEqual(chaveMaterial({ grupo: null, descricao: "Piso", unidade: "M2" }), "|piso|m²", "m2 → m²");
    assert(
      chaveMaterial({ grupo: null, descricao: "Piso", unidade: "m²" }) !== chaveMaterial({ grupo: null, descricao: "Piso", unidade: "cx" }),
      "unidade diferente = item diferente",
    );
  });

  await test(suite, "diff da lista: novos, mudaram, saem, comprados preservados e duplicatas somadas", () => {
    const atuais = [
      material({ descricao: "Cabo flexível 2,5mm" }),
      material({ descricao: "Disjuntor 20A", unidade: "un", quantidade: 4, preco_unitario: 18, valor_previsto: 72 }),
      material({ descricao: "Eletroduto 3/4", quantidade: 30, preco_unitario: 4, valor_previsto: 120 }),
      material({ descricao: "Caixa 4x2", unidade: "un", quantidade: 10, preco_unitario: 3, valor_previsto: 30, comprado: true }),
      material({ descricao: "Fita isolante", unidade: "un", quantidade: 2, preco_unitario: 8, valor_previsto: 16, ligado_a_gasto: true }),
    ];
    const proposta = [
      item(),
      item({ descricao: "disjuntor 20a", unidade: "UN", quantidade: 6, preco_unitario: 18, valor_total: 108 }),
      item({ descricao: "Tomada 10A", unidade: "un", quantidade: 5, preco_unitario: 12, valor_total: 60 }),
      item({ descricao: "Tomada 10A", unidade: "un", quantidade: 3, preco_unitario: 12, valor_total: 36 }),
    ];
    const diff = diffLista(atuais, proposta);
    assertEqual(diff.iguais.map((m) => m.descricao), ["Cabo flexível 2,5mm"], "iguais");
    assertEqual(diff.novos.map((m) => [m.descricao, m.quantidade, m.valor_previsto]), [["Tomada 10A", 8, 96]], "novos somados");
    assertEqual(
      diff.alterados.map((a) => a.mudancas.map((m) => [m.campo, m.antes, m.depois])),
      [[["quantidade", 4, 6], ["valor_previsto", 72, 108]]],
      "alterados",
    );
    assertEqual(
      diff.removidos.map((r) => [r.atual.descricao, r.bloqueado]),
      [["Eletroduto 3/4", false], ["Caixa 4x2", true], ["Fita isolante", true]],
      "removidos",
    );

    const tudo = new Set([
      selecaoNovo(diff.novos[0]?.chave ?? ""),
      selecaoAlterado("id-Disjuntor 20A"),
      selecaoRemovido("id-Eletroduto 3/4"),
      selecaoRemovido("id-Caixa 4x2"),
    ]);
    const aplicacao = aplicacaoSelecionada(diff, tudo);
    assertEqual(aplicacao.novos.length, 1, "aplica novo");
    assertEqual(aplicacao.alterados.map((a) => [a.id, a.quantidade]), [["id-Disjuntor 20A", 6]], "aplica alterado");
    assertEqual(aplicacao.remover, ["id-Eletroduto 3/4"], "nunca remove comprado");
    const parcial = aplicacaoSelecionada(diff, new Set([selecaoAlterado("id-Disjuntor 20A")]));
    assertEqual([parcial.novos.length, parcial.alterados.length, parcial.remover.length], [0, 1, 0], "só o marcado");
    // Aprovação automática: igual a marcar tudo; comprados e ligados a gasto continuam na lista.
    assertEqual(aplicacaoCompleta(diff), aplicacao, "aprovação automática aplica tudo menos os bloqueados");
  });

  await test(suite, "diff da lista: planilha com outra grafia não duplica seção nem apaga fornecedor", () => {
    const atuais = [
      material({ descricao: "Cabo flexível 2,5mm", fornecedor: "Leroy Merlin" }),
      material({ descricao: "Tubo PVC 25mm", grupo: "Hidráulica", unidade: "br", quantidade: 12, preco_unitario: 21, valor_previsto: 252 }),
    ];
    const proposta = [
      item({ grupo: "ELÉTRICA", descricao: "CABO FLEXIVEL 2,5MM", quantidade: 120, valor_total: 300 }),
      item({ grupo: "HIDRÁULICA", descricao: "Tubo PVC 25mm", unidade: "barra", quantidade: 12, preco_unitario: 21, valor_total: 252 }),
      item({ grupo: "ELETRICA", descricao: "Caixa 4x2", unidade: "un", quantidade: 10, preco_unitario: 3.5, valor_total: 35 }),
    ];
    const diff = diffLista(atuais, proposta);
    assertEqual(diff.iguais.map((m) => m.descricao), ["Tubo PVC 25mm"], "unidade e grupo com outra grafia: sem mudança");
    assertEqual(
      diff.alterados.map((a) => [a.proposto.grupo, a.proposto.descricao, a.proposto.fornecedor, a.mudancas.map((m) => m.campo)]),
      [["Elétrica", "Cabo flexível 2,5mm", "Leroy Merlin", ["quantidade", "valor_previsto"]]],
      "alterado mantém grafia e fornecedor atuais",
    );
    assertEqual(diff.novos.map((m) => m.grupo), ["Elétrica"], "novo entra na seção existente");
  });

  await test(suite, "resumo de materiais: previsto, comprado e pago sem contar gasto duas vezes", () => {
    const resumo = resumirMateriais(
      [
        { id: "a", valor_previsto: 100, comprado: true, gastoIds: ["g1"] },
        { id: "b", valor_previsto: 50, comprado: true, gastoIds: ["g2"] },
        { id: "c", valor_previsto: 30, comprado: true, gastoIds: ["g2"] },
        { id: "d", valor_previsto: null, comprado: false, gastoIds: [] },
      ],
      new Map([
        ["g1", 120],
        ["g2", 70],
      ]),
    );
    assertEqual(
      [resumo.itens, resumo.comprados, resumo.totalPrevisto, resumo.itensSemValor, resumo.previstoComprados, resumo.pagoLigado],
      [4, 3, 180, 1, 180, 190],
      "totais",
    );
    assertEqual(resumo.pagamentos.get("a")?.pagoExclusivo, 120, "pago exclusivo");
    assertEqual(resumo.pagamentos.get("b")?.comprasCompartilhadas, [{ gastoId: "g2", valor: 70, itens: 2 }], "compra compartilhada");
  });

  await test(suite, "arquivos: planilhas por mimetype ou extensão, PDF, Word .docx, e recusa .doc", () => {
    const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    assertEqual(tipoDocumento(xlsx, "lista.xlsx"), { tipo: "planilha", mimeType: xlsx }, "xlsx");
    assertEqual(tipoDocumento("application/octet-stream", "Lista.XLSX"), { tipo: "planilha", mimeType: xlsx }, "octet-stream + .xlsx");
    assertEqual(tipoDocumento("text/plain", "itens.csv"), { tipo: "planilha", mimeType: "text/csv" }, "csv como text/plain");
    assertEqual(tipoDocumento("application/pdf", null), { tipo: "pdf", mimeType: "application/pdf" }, "pdf");
    const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    assertEqual(tipoDocumento(docx, "ata.docx"), { tipo: "docx", mimeType: docx }, "docx");
    assertEqual(tipoDocumento("application/octet-stream", "Orçamento.DOCX"), { tipo: "docx", mimeType: docx }, "octet-stream + .docx");
    assertEqual(tipoDocumento("application/msword", "orcamento.doc"), null, "doc");
    assertEqual(tipoDocumento("application/octet-stream", "foto.heic"), null, "extensão desconhecida");
  });

  await test(suite, "documentos: guarda PDF/Word/planilha sempre, foto só com evento, nunca áudio ou texto", () => {
    assertEqual(
      [deveGuardar("documento", false), deveGuardar("imagem", true), deveGuardar("imagem", false), deveGuardar("audio", true), deveGuardar("texto", true)],
      [true, true, false, false, false],
      "o que guardar",
    );
    const obra = "7e681ed1-930f-46d3-92f4-8330c0f7a82b";
    assertEqual(caminhoDocumento(obra, "3B7F12E69D20BF934327", "Lista Elétrica.docx", "application/octet-stream"), `${obra}/3B7F12E69D20BF934327.docx`, "extensão do nome");
    assertEqual(caminhoDocumento(obra, "app:4f1c", null, "image/jpeg"), `${obra}/app-4f1c.jpg`, "id do app e extensão pelo mimetype");
    assertEqual(caminhoDocumento(obra, "../../x", null, "application/pdf"), `${obra}/------x.pdf`, "não sai da pasta da obra");
    assertEqual(extensaoDoArquivo(null, "application/x-desconhecido"), "bin", "extensão desconhecida");
    assertEqual([limparNomeArquivo("C:\\notas\\nf 123.pdf"), limparNomeArquivo("  "), limparNomeArquivo(null)], ["nf 123.pdf", null, null], "nome limpo");
  });

  await test(suite, "Word .docx → texto com parágrafos e tabelas; recusa arquivo ilegível ou vazio", () => {
    const esperado = "Ata da reunião & obra (café)\nComprar rejunte cinza\nItem | Qtd\nRejunte cinza | 6 kg";
    for (const comprimir of [true, false]) {
      const docx = zip({ "[Content_Types].xml": "<Types/>", "word/document.xml": DOCUMENTO_XML }, comprimir);
      assertEqual(docxParaTexto(docx), { texto: esperado, cortado: false }, comprimir ? "deflate" : "sem compressão");
    }
    const motivo = (bytes: Uint8Array) => {
      try {
        docxParaTexto(bytes);
        return "ok";
      } catch (error) {
        return error instanceof DocxError ? error.motivo : "outro erro";
      }
    };
    assertEqual(motivo(new TextEncoder().encode("não é zip")), "ilegivel", "não é zip");
    assertEqual(motivo(zip({ "xl/workbook.xml": "<x/>" }, true)), "ilegivel", "zip sem documento do Word");
    assertEqual(motivo(zip({ "word/document.xml": "<w:document><w:body><w:p/></w:body></w:document>" }, true)), "vazio", "vazio");
    const truncado = zip({ "word/document.xml": DOCUMENTO_XML }, true).slice(0, 40);
    assertEqual(motivo(truncado), "ilegivel", "zip truncado");
  });

  await test(suite, "link do Google Sheets: extrai o id e ignora outros links", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
    assertEqual(extractGoogleSheetsId(`Segue a lista https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`), id, "link");
    assertEqual(extractGoogleSheetsId("https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz/edit"), null, "Docs");
    assertEqual(extractGoogleSheetsId("http://docs.google.com.evil.com/spreadsheets/d/xxxxxxxxxxxxxxxxxxxxxxxx"), null, "domínio falso");
    assertEqual(extractGoogleSheetsId(null), null, "sem texto");
  });

  await test(suite, "planilha → texto por aba, sem linhas vazias, em blocos", async () => {
    let XLSX: typeof import("xlsx");
    let planilha: typeof import("../src/lib/materiais/planilha");
    try {
      XLSX = await import("xlsx");
      planilha = await import("../src/lib/materiais/planilha");
    } catch {
      throw new AssertionError("dependência 'xlsx' (SheetJS) não instalada");
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ["Lista de materiais - Elétrica"],
        [],
        ["Item", "Un", "Qtd", "Unitário"],
        ["Cabo 2,5mm", "m", 100, 2.5],
        ["Disjuntor 20A", "un", 4, 18],
      ]),
      "Elétrica",
    );
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Item", "Qtd"], ["Tubo PVC 25mm", 12]]), "Hidráulica");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([[]]), "Vazia");
    const bytes = new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));

    const texto = planilha.planilhaParaTexto(bytes, { csv: false });
    assertEqual([texto.abas, texto.linhas, texto.blocos.length], [2, 6, 2], "abas, linhas e blocos");
    assert(texto.blocos[0]?.includes("### Aba: Elétrica\nLista de materiais - Elétrica") ?? false, "cabeçalho da aba");
    assert(texto.blocos[0]?.includes("Cabo 2,5mm;m;100;2.5") ?? false, "números crus com ';'");

    const csv = new TextEncoder().encode("Item;Qtd\nCimento CP-II;10\n\n");
    assertEqual(planilha.planilhaParaTexto(csv, { csv: true }).linhas, 2, "csv");

    const grande = XLSX.utils.book_new();
    const linhas = Array.from({ length: planilha.MAX_LINHAS + 5 }, (_, i) => [`Item ${i}`, i + 1]);
    XLSX.utils.book_append_sheet(grande, XLSX.utils.aoa_to_sheet(linhas), "Muitas");
    let erro = "";
    try {
      planilha.planilhaParaTexto(new Uint8Array(XLSX.write(grande, { type: "array", bookType: "xlsx" })), { csv: false });
    } catch (error) {
      erro = error instanceof planilha.PlanilhaError ? error.motivo : "outro";
    }
    assertEqual(erro, "grande_demais", "limite de linhas");
  });

  await test(suite, "webhook: filtra evento, conversa privada e fromMe", () => {
    assertEqual(parseMessagesUpsert({ event: "connection.update", data: {} }), { kind: "skip", reason: "irrelevant_event" }, "evento");
    assertEqual(parseMessagesUpsert(upsert({ conversation: "oi" }, { remoteJid: "5511@s.whatsapp.net" })), { kind: "skip", reason: "not_group" }, "conversa privada");
    assertEqual(parseMessagesUpsert(upsert({ conversation: "oi" }, { fromMe: true })), { kind: "skip", reason: "from_me" }, "fromMe");
    assertEqual(
      parseMessagesUpsert(upsert({ conversation: "oi" }, { fromMe: true }), { aceitarProprias: true }).kind,
      "message",
      "fromMe aceito só quando pedido (teste local)",
    );
    assertEqual(
      parseMessagesUpsert(upsert({ conversation: "oi" }, { remoteJid: "5511999999999@s.whatsapp.net", fromMe: true }), { aceitarProprias: true }),
      { kind: "skip", reason: "not_group" },
      "conversa privada continua ignorada",
    );
    assertEqual(parseMessagesUpsert("lixo"), { kind: "skip", reason: "invalid_payload" }, "payload inválido");
  });

  await test(suite, "webhook: extrai texto, áudio, PDF e planilha", () => {
    const texto = parseMessagesUpsert(upsert({ extendedTextMessage: { text: "Chegou o porcelanato" } }));
    assert(texto.kind === "message", "texto deveria ser processado");
    assertEqual(
      [texto.groupJid, texto.tipoMidia, texto.text, texto.remetente, texto.media],
      [GROUP, "texto", "Chegou o porcelanato", "Carlos Pedreiro", null],
      "texto",
    );

    const audio = parseMessagesUpsert(upsert({ audioMessage: { mimetype: "audio/ogg; codecs=opus" } }));
    assert(audio.kind === "message", "áudio deveria ser processado");
    assertEqual([audio.tipoMidia, audio.media?.mimeType], ["audio", "audio/ogg; codecs=opus"], "áudio");

    const pdf = parseMessagesUpsert(
      upsert({ documentWithCaptionMessage: { message: { documentMessage: { mimetype: "application/pdf", caption: "NF", fileName: "nf.pdf" } } } })
    );
    assert(pdf.kind === "message", "PDF deveria ser processado");
    assertEqual([pdf.tipoMidia, pdf.text], ["documento", "Arquivo: nf.pdf\nNF"], "pdf");

    const doc = parseMessagesUpsert(upsert({ documentMessage: { mimetype: "application/msword" } }));
    assertEqual(doc, { kind: "skip", reason: "unsupported_document" }, "doc (Word antigo)");

    const docx = parseMessagesUpsert(upsert({ documentMessage: { mimetype: "application/octet-stream", fileName: "Ata.docx" } }));
    assert(docx.kind === "message", "docx deveria ser processado");
    assertEqual(docx.media?.mimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "mime do docx");

    const xlsx = parseMessagesUpsert(
      upsert({ documentMessage: { mimetype: "application/octet-stream", fileName: "Materiais.xlsx", caption: "lista nova" } }),
    );
    assert(xlsx.kind === "message", "planilha deveria ser processada");
    assertEqual(
      [xlsx.tipoMidia, xlsx.fileName, xlsx.media?.mimeType],
      ["documento", "Materiais.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      "planilha",
    );
  });

  await test(suite, "código de vínculo do grupo: extrai, normaliza e rejeita ambíguos", () => {
    assertEqual(extractCodigoVinculo("OBRA-7K2Q9X"), "OBRA-7K2Q9X", "código puro");
    assertEqual(extractCodigoVinculo("Vinculando: obra-7k2q9x ok"), "OBRA-7K2Q9X", "minúsculas no meio do texto");
    assertEqual(extractCodigoVinculo("OBRA-7K2Q0X"), null, "0 não faz parte do alfabeto");
    assertEqual(extractCodigoVinculo("OBRA-7K2Q9XY"), null, "7 caracteres");
    assertEqual(extractCodigoVinculo("Bom dia"), null, "sem código");
    assertEqual(extractCodigoVinculo(null), null, "sem texto");
  });

  await test(suite, "parse de valor digitado em pt-BR", () => {
    assertEqual(parseDecimalInput("1.250,50"), 1250.5, "1.250,50");
    assertEqual(parseDecimalInput("R$ 80"), 80, "R$ 80");
    assertEqual(parseDecimalInput("99.9"), 99.9, "99.9");
    assertEqual(parseDecimalInput("abc"), null, "abc");
  });
}

// ---------------------------------------------------------------------------
// Suíte live (Gemini real)
// ---------------------------------------------------------------------------

/** Segunda-feira, 07/12/2026, 10:00 em São Paulo. "sexta" → 2026-12-11. */
const REFERENCE_NOW = new Date("2026-12-07T13:00:00.000Z");

interface LiveCase {
  name: string;
  text: string;
  check: (extraction: Extraction) => void;
}

/** O único evento da mensagem (falha se vier zero ou mais de um). */
function unico(e: Extraction): Extraction["eventos"][number] {
  assertEqual(e.eventos.map((evento) => evento.tipo_evento).length, 1, "quantidade de eventos");
  const [evento] = e.eventos;
  assert(evento !== undefined, "evento");
  return evento;
}

const LIVE_CASES: LiveCase[] = [
  {
    name: "ruído → nenhum evento",
    text: "Bom dia pessoal 👍👍",
    check: (e) => {
      assertEqual(e.eventos, [], "eventos");
      assertEqual(toEventosExtraidos(e), [], "nada persistível");
    },
  },
  {
    name: "gargalo com data relativa → pendencia que trava etapa, prazo 2026-12-11",
    text: "Pessoal, o gesseiro precisa fechar o forro da sala até sexta, senão o eletricista não consegue passar a fiação.",
    check: (e) => {
      const evento = unico(e);
      assertEqual(evento.tipo_evento, "pendencia", "tipo_evento");
      assert(evento.pendencia !== null, "pendencia preenchida");
      assertEqual(evento.pendencia.trava_etapa, true, "trava_etapa");
      assertEqual(evento.pendencia.prazo_data, "2026-12-11", "prazo_data");
      assert(evento.pendencia.etapa_afetada !== null, "etapa_afetada preenchida");
    },
  },
  {
    name: "gasto → R$ 1.250,00 em material",
    text: "Paguei R$ 1.250,00 de cimento e areia na Casa do Construtor agora há pouco no pix.",
    check: (e) => {
      const evento = unico(e);
      assertEqual(evento.tipo_evento, "gasto", "tipo_evento");
      assert(evento.gasto !== null, "gasto preenchido");
      assertEqual(evento.gasto.valor_total, 1250, "valor_total");
      assertEqual(evento.gasto.categoria, "material", "categoria");
    },
  },
  {
    name: "dois assuntos → gasto de 800 e pendência com a arquiteta",
    text: "Comprei o cooktop por 800, mas tô esperando o retorno da arquiteta.",
    check: (e) => {
      assertEqual(e.eventos.map((evento) => evento.tipo_evento), ["gasto", "pendencia"], "tipos");
      assertEqual(e.eventos[0]?.gasto?.valor_total, 800, "valor do cooktop");
      assert(/arquitet/i.test(JSON.stringify(e.eventos[1]?.pendencia)), "pendência cita a arquiteta");
    },
  },
  {
    name: "uma compra com vários itens → um gasto só",
    text: "Paguei R$ 640 na Leroy: 10 sacos de argamassa, 2 baldes e uma desempenadeira.",
    check: (e) => {
      const evento = unico(e);
      assertEqual(evento.tipo_evento, "gasto", "tipo_evento");
      assertEqual(evento.gasto?.valor_total, 640, "valor_total");
    },
  },
  {
    name: "lista em texto → lista_materiais com quantidades",
    text: "Lista pra hidráulica:\n- 12 barras de tubo PVC 25mm\n- 20 joelhos 90° 25mm\n- 2 registros de gaveta 3/4",
    check: (e) => {
      const evento = unico(e);
      assertEqual(evento.tipo_evento, "lista_materiais", "tipo_evento");
      assert(evento.lista_materiais !== null, "lista preenchida");
      assertEqual(evento.lista_materiais.itens.map((i) => i.quantidade), [12, 20, 2], "quantidades");
    },
  },
];

const ITEM_GASTO_LIVE = "gasto ligado ao item da lista → sugere o porcelanato 60x60";

async function liveSuite(live: boolean, requireLive: boolean): Promise<void> {
  const suite = "live";
  const nomes = [...LIVE_CASES.map((liveCase) => liveCase.name), ITEM_GASTO_LIVE];
  if (!live || !process.env.GEMINI_API_KEY) {
    const reason = !live ? "chama o Gemini (pago): rode npm run test:live" : "GEMINI_API_KEY ausente";
    for (const nome of nomes) {
      if (requireLive) outcomes.push({ suite, name: nome, status: "fail", detail: reason });
      else skip(suite, nome, reason);
    }
    return;
  }

  const env = getGeminiEnv();
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  for (const liveCase of LIVE_CASES) {
    await test(suite, liveCase.name, async () => {
      const extraction = await extractEvent({
        ai,
        model: env.GEMINI_MODEL,
        text: liveCase.text,
        media: null,
        now: REFERENCE_NOW,
      });
      // extractEvent já valida com Zod; revalida explicitamente para o relatório.
      const reparsed = ExtractionSchema.safeParse(extraction);
      assert(reparsed.success, `schema: ${reparsed.success ? "" : z.prettifyError(reparsed.error)}`);
      try {
        liveCase.check(reparsed.data);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new AssertionError(`${message}\n      saída: ${JSON.stringify(reparsed.data)}`);
      }
    });
  }

  await test(suite, ITEM_GASTO_LIVE, async () => {
    const pendentes = [
      { id: "cabo", descricao: "Cabo flexível 2,5mm", quantidade: 100, unidade: "m" },
      { id: "porc60", descricao: "Porcelanato 60x60 acetinado", quantidade: 38, unidade: "m²" },
      { id: "porc90", descricao: "Porcelanato 90x90 polido", quantidade: 12, unidade: "m²" },
      { id: "arg", descricao: "Argamassa AC-III", quantidade: 20, unidade: "sc" },
    ];
    const gasto = { descricao: "Porcelanato 60x60, 38 m²", valor_total: 4380.9, fornecedor_ou_recebedor: "Leroy Merlin" };
    const candidatos = candidatosParaGasto(gasto.descricao, pendentes);
    const itens = await sugerirItensDoGasto({ ai, model: env.GEMINI_MODEL, gasto, candidatos });
    assertEqual(itens, ["porc60"], "itens sugeridos");
  });
}

// ---------------------------------------------------------------------------
// Execução e relatório
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const requireLive = process.argv.includes("--require-live");
  const live = requireLive || process.argv.includes("--live");
  await offlineSuite();
  await liveSuite(live, requireLive);

  const symbol = { pass: "✔", fail: "✘", skip: "○" } as const;
  let currentSuite = "";
  for (const outcome of outcomes) {
    if (outcome.suite !== currentSuite) {
      currentSuite = outcome.suite;
      console.log(`\n${currentSuite === "live" ? `Suíte live (Gemini ${process.env.GEMINI_MODEL || "gemini-3.5-flash"})` : "Suíte offline"}`);
    }
    const detail = outcome.detail ? `  (${outcome.detail})` : "";
    console.log(`  ${symbol[outcome.status]} ${outcome.name}${detail}`);
  }

  const count = (status: Outcome["status"]) => outcomes.filter((o) => o.status === status).length;
  console.log(`\nResultado: ${count("pass")} passaram, ${count("fail")} falharam, ${count("skip")} ignorados`);
  if (count("fail") > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
