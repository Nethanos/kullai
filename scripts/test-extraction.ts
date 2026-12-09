/**
 * Automated test of the extraction contract.
 *
 *   npm run test:extraction
 *
 * Offline suite (always runs): validates the Zod schema of the AI output, parity
 * with the `responseSchema` sent to Gemini and the webhook parser/filters.
 *
 * Live suite (only with `--live`, or `npm run test:live`): calls the real Gemini
 * (noise, bottleneck with a relative date, expense, expense linked to a list item and materials
 * list) and validates the output. Costs money: ~8 calls per run, so it
 * never runs on its own, not even when there is a GEMINI_API_KEY in `.env.local`. With
 * `--require-live`, a missing key makes the script fail.
 *
 * Exits with code 1 if any check fails.
 */
import { existsSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { GoogleGenAI, MediaModality, type Schema } from "@google/genai";
import { z } from "zod";
import { getGeminiEnv } from "../src/env";
import { parseMessagesUpsert } from "../src/lib/evolution/schema";
import { extractEvent } from "../src/lib/extraction/extract";
import { MAX_CANDIDATES, candidatesForExpense, keywords, suggestExpenseItems } from "../src/lib/extraction/expense-items";
import {
  EXPENSE_CATEGORIES,
  DailyLogSchema,
  AIEventObjectSchema,
  AIEventSchema,
  ExtractionObjectSchema,
  ExtractionSchema,
  MAX_EVENTS_PER_MESSAGE,
  ExpenseAISchema,
  ListItemSchema,
  MaterialsListAISchema,
  TaskSchema,
  EVENT_TYPES,
  geminiEventSchema,
  geminiListItemSchema,
  geminiListResponseSchema,
  geminiResponseSchema,
  toExtractedEvent,
  toExtractedEvents,
  type Extraction,
  type ListItem,
} from "../src/lib/extraction/schema";
import { DocxError, docxToText } from "../src/lib/documents/docx";
import { documentPath, shouldStore, fileExtension, cleanFileName } from "../src/lib/documents/storage";
import { parseDecimalInput } from "../src/lib/format";
import { documentKind } from "../src/lib/materials/file-types";
import { materialMatchKey } from "../src/lib/materials/match-key";
import {
  fullApplication,
  selectedApplication,
  diffList,
  changedSelection,
  newSelection,
  removedSelection,
  type CurrentMaterial,
} from "../src/lib/materials/diff";
import { extractGoogleSheetsId } from "../src/lib/materials/google-sheets";
import { summarizeMaterials } from "../src/lib/materials/summary";
import { extractLinkCode } from "../src/lib/projects/link-code";
import { usageRecord } from "../src/lib/extraction/usage";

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
    `${label}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`,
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

const validTask = {
  event_type: "task",
  task: {
    title: "Fechar o forro de gesso",
    assignee: "Gesseiro",
    due_date: "2026-12-11",
    blocks_stage: true,
    affected_stage: "Elétrica",
  },
  expense: null,
  daily_log: null,
  materials_list: null,
};

const validExpense = {
  event_type: "expense",
  task: null,
  expense: {
    description: "Cimento e areia",
    total_amount: 1250,
    category: "material",
    payee: "Casa do Construtor",
    paid_on: null,
  },
  daily_log: null,
  materials_list: null,
};

const validDailyLog = {
  event_type: "daily_log",
  task: null,
  expense: null,
  daily_log: { area: "Cozinha", progress: "Piso assentado", crew: "" },
  materials_list: null,
};

/** AI output for a message with the given events (none = nothing actionable). */
const msg = (...events: object[]) => ({ transcript_or_summary: "Mensagem de teste.", events });

const item = (overrides: Partial<ListItem> = {}): ListItem => ({
  section: "Elétrica",
  description: "Cabo flexível 2,5mm",
  unit: "m",
  quantity: 100,
  unit_price: 2.5,
  total_amount: 250,
  supplier: null,
  ...overrides,
});

const validList = {
  event_type: "materials_list",
  task: null,
  expense: null,
  daily_log: null,
  materials_list: {
    title: "Materiais elétrica",
    items: [
      item(),
      // Empty total in the spreadsheet: computed as quantity × unit price.
      { ...item({ description: "Disjuntor 20A", unit: "un", quantity: 4, unit_price: 18 }), total_amount: "" },
    ],
  },
};

/** Minimal zip to test .docx reading without dependencies (CRC is not checked by the reader). */
function zip(entries: Record<string, string>, compress: boolean): Uint8Array {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content, "utf8");
    const body = compress ? deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(compress ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(compress ? 8 : 0, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

const DOCUMENT_XML = [
  '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="w"><w:body>',
  "<w:p><w:r><w:t>Ata da reunião &amp; obra (caf&#233;)</w:t></w:r></w:p>",
  '<w:p><w:r><w:t xml:space="preserve">Comprar </w:t></w:r><w:r><w:t>rejunte</w:t><w:tab/><w:t>cinza</w:t></w:r></w:p>',
  "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Qtd</w:t></w:r></w:p></w:tc></w:tr>",
  "<w:tr><w:tc><w:p><w:r><w:t>Rejunte</w:t></w:r></w:p><w:p><w:r><w:t>cinza</w:t></w:r></w:p></w:tc>",
  "<w:tc><w:p><w:r><w:t>6 kg</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/></w:body></w:document>",
].join("\n");

function material(overrides: Partial<CurrentMaterial> & { description: string }): CurrentMaterial {
  const base = {
    id: overrides.id ?? `id-${overrides.description}`,
    section: "Elétrica",
    unit: "m",
    quantity: 100,
    unit_price: 2.5,
    planned_amount: 250,
    supplier: null,
    purchased: false,
    linked_to_expense: false,
    ...overrides,
  };
  return { ...base, match_key: materialMatchKey(base) };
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
// Offline suite
// ---------------------------------------------------------------------------

function geminiProperties(schema: Schema): Record<string, Schema> {
  return schema.properties ?? {};
}

async function offlineSuite(): Promise<void> {
  const suite = "offline";

  await test(suite, "accepts a valid event of each type and a message with several or no events", () => {
    for (const fixture of [validTask, validExpense, validDailyLog, validList]) {
      const parsed = AIEventSchema.safeParse(fixture);
      assert(parsed.success, `${fixture.event_type} should be valid: ${parsed.error?.message ?? ""}`);
    }
    assertEqual(ExtractionSchema.parse(msg(validExpense, validTask)).events.length, 2, "two events");
    assertEqual(ExtractionSchema.parse(msg()).events, [], "no events");
    assert(!ExtractionSchema.safeParse({ events: [] }).success, "transcript required");
  });

  await test(suite, "normalizes ISO datetime to YYYY-MM-DD and empty to null", () => {
    const parsed = AIEventSchema.parse({
      ...validTask,
      task: { ...validTask.task, due_date: "2026-12-11T00:00:00.000Z", affected_stage: "  " },
    });
    assertEqual(parsed.task?.due_date, "2026-12-11", "due_date");
    assertEqual(parsed.task?.affected_stage, null, "affected_stage");
    assertEqual(AIEventSchema.parse(validDailyLog).daily_log?.crew, null, "crew");
  });

  await test(suite, "rejects event_type without the matching object", () => {
    assert(!AIEventSchema.safeParse({ ...validExpense, expense: null }).success, "null expense should fail");
    assert(!AIEventSchema.safeParse({ ...validTask, task: null }).success, "null task should fail");
    assert(!ExtractionSchema.safeParse(msg(validDailyLog, { ...validExpense, expense: null })).success, "one invalid event invalidates the message");
  });

  await test(suite, "rejects invalid category, amount, date and type", () => {
    const withExpense = (expense: Record<string, unknown>) => ({ ...validExpense, expense: { ...validExpense.expense, ...expense } });
    assert(!AIEventSchema.safeParse(withExpense({ category: "ferramenta" })).success, "invalid category");
    assert(!AIEventSchema.safeParse(withExpense({ total_amount: "1.250,00" })).success, "amount as string");
    assert(!AIEventSchema.safeParse(withExpense({ total_amount: -10 })).success, "negative amount");
    assert(!AIEventSchema.safeParse(withExpense({ paid_on: "11/12/2026" })).success, "dd/mm/yyyy date");
    assert(!AIEventSchema.safeParse({ ...validDailyLog, event_type: "ignore" }).success, "ignore is not an event type");
  });

  await test(suite, "toExtractedEvents: one per subject, in order, reduced to the sub-object and capped", () => {
    assertEqual(toExtractedEvents(ExtractionSchema.parse(msg())), [], "nothing actionable");
    const events = toExtractedEvents(ExtractionSchema.parse(msg(validExpense, validTask)));
    assertEqual(events.map((event) => event.event_type), ["expense", "task"], "order");
    assertEqual(events[0]?.event_type === "expense" ? events[0].data.total_amount : null, 1250, "amount");
    const many = ExtractionSchema.parse(msg(...Array.from({ length: MAX_EVENTS_PER_MESSAGE + 2 }, () => validDailyLog)));
    assertEqual(toExtractedEvents(many).length, MAX_EVENTS_PER_MESSAGE, "per-message limit");
    const withEmptyList = msg(validDailyLog, { ...validList, materials_list: { title: "Pagamentos", items: [] } });
    assertEqual(toExtractedEvents(ExtractionSchema.parse(withEmptyList)).map((e) => e.event_type), ["daily_log"], "empty list dropped");
  });

  await test(suite, "Gemini responseSchema is in parity with Zod", () => {
    const root = geminiProperties(geminiResponseSchema);
    assertEqual(Object.keys(root).sort(), Object.keys(ExtractionObjectSchema.shape).sort(), "root fields");
    assertEqual([...(geminiResponseSchema.required ?? [])].sort(), Object.keys(root).sort(), "root required");
    assertEqual(root.events?.items, geminiEventSchema, "events uses the event schema");
    assertEqual(root.events?.maxItems, String(MAX_EVENTS_PER_MESSAGE), "events limit");

    const event = geminiProperties(geminiEventSchema);
    assertEqual(Object.keys(event).sort(), Object.keys(AIEventObjectSchema.shape).sort(), "event fields");
    assertEqual([...(geminiEventSchema.required ?? [])].sort(), Object.keys(event).sort(), "event required");
    assertEqual(event.event_type?.enum, [...EVENT_TYPES], "event_type enum");

    const nested = {
      task: TaskSchema,
      expense: ExpenseAISchema,
      daily_log: DailyLogSchema,
      materials_list: MaterialsListAISchema,
    } as const;
    for (const [key, zodSchema] of Object.entries(nested)) {
      const gemini = event[key];
      assert(gemini !== undefined, `field ${key} missing from responseSchema`);
      assert(gemini.nullable === true, `${key} should be nullable`);
      const props = geminiProperties(gemini);
      assertEqual(Object.keys(props).sort(), Object.keys(zodSchema.shape).sort(), `fields of ${key}`);
      assertEqual([...(gemini.required ?? [])].sort(), Object.keys(props).sort(), `required of ${key}`);
    }
    assertEqual(geminiProperties(event.expense ?? {}).category?.enum, [...EXPENSE_CATEGORIES], "category enum");

    const itemProps = geminiProperties(geminiListItemSchema);
    assertEqual(Object.keys(itemProps).sort(), Object.keys(ListItemSchema.shape).sort(), "list item fields");
    assertEqual([...(geminiListItemSchema.required ?? [])].sort(), Object.keys(itemProps).sort(), "item required");
    assertEqual(geminiProperties(event.materials_list ?? {}).items?.items, geminiListItemSchema, "list items in the classifier");
    assertEqual(geminiProperties(geminiListResponseSchema).items?.items, geminiListItemSchema, "items in the spreadsheet extractor");
    assertEqual(geminiListResponseSchema.nullable, false, "spreadsheet extractor is not nullable");
  });

  await test(suite, "list: computes total as quantity × unit price and drops an empty list", () => {
    const event = toExtractedEvent(AIEventSchema.parse(validList));
    assert(event?.event_type === "materials_list", "should become materials_list");
    assertEqual(event.data.items.map((i) => i.total_amount), [250, 72], "totals");
    const empty = { ...validList, materials_list: { title: "Pagamentos", items: [] } };
    assertEqual(toExtractedEvent(AIEventSchema.parse(empty)), null, "empty list");
    assert(!AIEventSchema.safeParse({ ...validList, materials_list: null }).success, "null list should fail");
  });

  await test(suite, "expense comes out of classification without suggested items (suggestion is separate)", () => {
    const event = toExtractedEvent(AIEventSchema.parse(validExpense));
    assert(event?.event_type === "expense", "expense");
    assertEqual(event.data.suggested_material_ids, [], "suggested_material_ids");
  });

  await test(suite, "expense items: keywords without accents, plurals and stop words", () => {
    assertEqual([...keywords("Caixas de Passagem 4x2 com Tubos")], ["caixa", "passagem", "4x2", "tubo"], "words");
    assertEqual([...keywords("Metais e Conexões")], ["metal", "conexao"], "irregular plural");
    assertEqual([...keywords("Cabo flexível 2,5mm 20A")], ["cabo", "flexivel", "2,5", "20"], "measure split from unit");
    assertEqual([...keywords("Cabo 2,5 mm²")], ["cabo", "2,5"], "mm² as in the list");
  });

  await test(suite, "expense items: candidates only with a shared word, most similar first", () => {
    const items = [
      { id: "cabo", description: "Cabo flexível 2,5mm", quantity: 100, unit: "m" },
      { id: "porc", description: "Porcelanato 60x60 acetinado", quantity: 38, unit: "m²" },
      { id: "porc2", description: "Porcelanato 90x90 polido", quantity: 12, unit: "m²" },
      { id: "arg", description: "Argamassa AC-III", quantity: 20, unit: "sc" },
    ];
    assertEqual(candidatesForExpense("Porcelanato 60x60 na Leroy", items).map((i) => i.id), ["porc", "porc2"], "measure weighs more");
    assertEqual(candidatesForExpense("Mão de obra do eletricista", items), [], "no candidate: AI not called");
    assertEqual(candidatesForExpense("Pagamento", items), [], "stop word only");
    const many = Array.from({ length: 50 }, (_, i) => ({ ...items[0], id: `c${i}` }));
    assertEqual(candidatesForExpense("cabo", many).length, MAX_CANDIDATES, "candidate limit");
  });

  await test(suite, "item match key: ignores accents, case, spaces and unit synonyms", () => {
    assertEqual(
      materialMatchKey({ section: " Elétrica ", description: "Cabo  Flexível 2,5mm", unit: "Metros" }),
      materialMatchKey({ section: "eletrica", description: "cabo flexivel 2,5mm", unit: "m" }),
      "equivalent",
    );
    assertEqual(materialMatchKey({ section: null, description: "Piso", unit: "M2" }), "|piso|m²", "m2 → m²");
    assert(
      materialMatchKey({ section: null, description: "Piso", unit: "m²" }) !== materialMatchKey({ section: null, description: "Piso", unit: "cx" }),
      "different unit = different item",
    );
  });

  await test(suite, "list diff: new, changed, removed, purchased preserved and duplicates summed", () => {
    const current = [
      material({ description: "Cabo flexível 2,5mm" }),
      material({ description: "Disjuntor 20A", unit: "un", quantity: 4, unit_price: 18, planned_amount: 72 }),
      material({ description: "Eletroduto 3/4", quantity: 30, unit_price: 4, planned_amount: 120 }),
      material({ description: "Caixa 4x2", unit: "un", quantity: 10, unit_price: 3, planned_amount: 30, purchased: true }),
      material({ description: "Fita isolante", unit: "un", quantity: 2, unit_price: 8, planned_amount: 16, linked_to_expense: true }),
    ];
    const proposal = [
      item(),
      item({ description: "disjuntor 20a", unit: "UN", quantity: 6, unit_price: 18, total_amount: 108 }),
      item({ description: "Tomada 10A", unit: "un", quantity: 5, unit_price: 12, total_amount: 60 }),
      item({ description: "Tomada 10A", unit: "un", quantity: 3, unit_price: 12, total_amount: 36 }),
    ];
    const diff = diffList(current, proposal);
    assertEqual(diff.unchanged.map((m) => m.description), ["Cabo flexível 2,5mm"], "unchanged");
    assertEqual(diff.new.map((m) => [m.description, m.quantity, m.planned_amount]), [["Tomada 10A", 8, 96]], "new summed");
    assertEqual(
      diff.changed.map((c) => c.changes.map((m) => [m.field, m.before, m.after])),
      [[["quantity", 4, 6], ["planned_amount", 72, 108]]],
      "changed",
    );
    assertEqual(
      diff.removed.map((r) => [r.current.description, r.locked]),
      [["Eletroduto 3/4", false], ["Caixa 4x2", true], ["Fita isolante", true]],
      "removed",
    );

    const all = new Set([
      newSelection(diff.new[0]?.match_key ?? ""),
      changedSelection("id-Disjuntor 20A"),
      removedSelection("id-Eletroduto 3/4"),
      removedSelection("id-Caixa 4x2"),
    ]);
    const application = selectedApplication(diff, all);
    assertEqual(application.new.length, 1, "applies new");
    assertEqual(application.changed.map((c) => [c.id, c.quantity]), [["id-Disjuntor 20A", 6]], "applies changed");
    assertEqual(application.remove, ["id-Eletroduto 3/4"], "never removes purchased");
    const partial = selectedApplication(diff, new Set([changedSelection("id-Disjuntor 20A")]));
    assertEqual([partial.new.length, partial.changed.length, partial.remove.length], [0, 1, 0], "only the selected one");
    // Auto-approval: same as selecting everything; purchased and expense-linked items stay in the list.
    assertEqual(fullApplication(diff), application, "auto-approval applies everything except locked items");
  });

  await test(suite, "list diff: spreadsheet with different spelling doesn't duplicate a section or erase the supplier", () => {
    const current = [
      material({ description: "Cabo flexível 2,5mm", supplier: "Leroy Merlin" }),
      material({ description: "Tubo PVC 25mm", section: "Hidráulica", unit: "br", quantity: 12, unit_price: 21, planned_amount: 252 }),
    ];
    const proposal = [
      item({ section: "ELÉTRICA", description: "CABO FLEXIVEL 2,5MM", quantity: 120, total_amount: 300 }),
      item({ section: "HIDRÁULICA", description: "Tubo PVC 25mm", unit: "barra", quantity: 12, unit_price: 21, total_amount: 252 }),
      item({ section: "ELETRICA", description: "Caixa 4x2", unit: "un", quantity: 10, unit_price: 3.5, total_amount: 35 }),
    ];
    const diff = diffList(current, proposal);
    assertEqual(diff.unchanged.map((m) => m.description), ["Tubo PVC 25mm"], "unit and section with different spelling: no change");
    assertEqual(
      diff.changed.map((c) => [c.proposed.section, c.proposed.description, c.proposed.supplier, c.changes.map((m) => m.field)]),
      [["Elétrica", "Cabo flexível 2,5mm", "Leroy Merlin", ["quantity", "planned_amount"]]],
      "changed keeps current spelling and supplier",
    );
    assertEqual(diff.new.map((m) => m.section), ["Elétrica"], "new item goes into the existing section");
  });

  await test(suite, "materials summary: planned, purchased and paid without counting an expense twice", () => {
    const summary = summarizeMaterials(
      [
        { id: "a", planned_amount: 100, purchased: true, expenseIds: ["g1"] },
        { id: "b", planned_amount: 50, purchased: true, expenseIds: ["g2"] },
        { id: "c", planned_amount: 30, purchased: true, expenseIds: ["g2"] },
        { id: "d", planned_amount: null, purchased: false, expenseIds: [] },
      ],
      new Map([
        ["g1", 120],
        ["g2", 70],
      ]),
    );
    assertEqual(
      [summary.items, summary.purchased, summary.totalPlanned, summary.itemsWithoutAmount, summary.plannedPurchased, summary.linkedPaid],
      [4, 3, 180, 1, 180, 190],
      "totals",
    );
    assertEqual(summary.payments.get("a")?.exclusivePaid, 120, "exclusive paid");
    assertEqual(summary.payments.get("b")?.sharedPurchases, [{ expenseId: "g2", amount: 70, items: 2 }], "shared purchase");
  });

  await test(suite, "files: spreadsheets by mimetype or extension, PDF, Word .docx, and rejects .doc", () => {
    const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    assertEqual(documentKind(xlsx, "lista.xlsx"), { kind: "spreadsheet", mimeType: xlsx }, "xlsx");
    assertEqual(documentKind("application/octet-stream", "Lista.XLSX"), { kind: "spreadsheet", mimeType: xlsx }, "octet-stream + .xlsx");
    assertEqual(documentKind("text/plain", "itens.csv"), { kind: "spreadsheet", mimeType: "text/csv" }, "csv as text/plain");
    assertEqual(documentKind("application/pdf", null), { kind: "pdf", mimeType: "application/pdf" }, "pdf");
    const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    assertEqual(documentKind(docx, "ata.docx"), { kind: "docx", mimeType: docx }, "docx");
    assertEqual(documentKind("application/octet-stream", "Orçamento.DOCX"), { kind: "docx", mimeType: docx }, "octet-stream + .docx");
    assertEqual(documentKind("application/msword", "orcamento.doc"), null, "doc");
    assertEqual(documentKind("application/octet-stream", "foto.heic"), null, "unknown extension");
  });

  await test(suite, "documents: always stores PDF/Word/spreadsheet, photo only with an event, never audio or text", () => {
    assertEqual(
      [shouldStore("document", false), shouldStore("image", true), shouldStore("image", false), shouldStore("audio", true), shouldStore("text", true)],
      [true, true, false, false, false],
      "what to store",
    );
    const project = "7e681ed1-930f-46d3-92f4-8330c0f7a82b";
    assertEqual(documentPath(project, "3B7F12E69D20BF934327", "Lista Elétrica.docx", "application/octet-stream"), `${project}/3B7F12E69D20BF934327.docx`, "extension from the name");
    assertEqual(documentPath(project, "app:4f1c", null, "image/jpeg"), `${project}/app-4f1c.jpg`, "app id and extension from the mimetype");
    assertEqual(documentPath(project, "../../x", null, "application/pdf"), `${project}/------x.pdf`, "doesn't leave the project folder");
    assertEqual(fileExtension(null, "application/x-desconhecido"), "bin", "unknown extension");
    assertEqual([cleanFileName("C:\\notas\\nf 123.pdf"), cleanFileName("  "), cleanFileName(null)], ["nf 123.pdf", null, null], "clean name");
  });

  await test(suite, "Word .docx → text with paragraphs and tables; rejects unreadable or empty file", () => {
    const expected = "Ata da reunião & obra (café)\nComprar rejunte cinza\nItem | Qtd\nRejunte cinza | 6 kg";
    for (const compress of [true, false]) {
      const docx = zip({ "[Content_Types].xml": "<Types/>", "word/document.xml": DOCUMENT_XML }, compress);
      assertEqual(docxToText(docx), { text: expected, truncated: false }, compress ? "deflate" : "uncompressed");
    }
    const reason = (bytes: Uint8Array) => {
      try {
        docxToText(bytes);
        return "ok";
      } catch (error) {
        return error instanceof DocxError ? error.reason : "other error";
      }
    };
    assertEqual(reason(new TextEncoder().encode("não é zip")), "unreadable", "not a zip");
    assertEqual(reason(zip({ "xl/workbook.xml": "<x/>" }, true)), "unreadable", "zip without a Word document");
    assertEqual(reason(zip({ "word/document.xml": "<w:document><w:body><w:p/></w:body></w:document>" }, true)), "empty", "empty");
    const truncated = zip({ "word/document.xml": DOCUMENT_XML }, true).slice(0, 40);
    assertEqual(reason(truncated), "unreadable", "truncated zip");
  });

  await test(suite, "Google Sheets link: extracts the id and ignores other links", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
    assertEqual(extractGoogleSheetsId(`Segue a lista https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`), id, "link");
    assertEqual(extractGoogleSheetsId("https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz/edit"), null, "Docs");
    assertEqual(extractGoogleSheetsId("http://docs.google.com.evil.com/spreadsheets/d/xxxxxxxxxxxxxxxxxxxxxxxx"), null, "fake domain");
    assertEqual(extractGoogleSheetsId(null), null, "no text");
  });

  await test(suite, "spreadsheet → text per sheet, without empty rows, in chunks", async () => {
    let XLSX: typeof import("xlsx");
    let spreadsheet: typeof import("../src/lib/materials/spreadsheet");
    try {
      XLSX = await import("xlsx");
      spreadsheet = await import("../src/lib/materials/spreadsheet");
    } catch {
      throw new AssertionError("dependency 'xlsx' (SheetJS) not installed");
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

    const text = spreadsheet.spreadsheetToText(bytes, { csv: false });
    assertEqual([text.sheets, text.rows, text.chunks.length], [2, 6, 2], "sheets, rows and chunks");
    assert(text.chunks[0]?.includes("### Aba: Elétrica\nLista de materiais - Elétrica") ?? false, "sheet header");
    assert(text.chunks[0]?.includes("Cabo 2,5mm;m;100;2.5") ?? false, "raw numbers with ';'");

    const csv = new TextEncoder().encode("Item;Qtd\nCimento CP-II;10\n\n");
    assertEqual(spreadsheet.spreadsheetToText(csv, { csv: true }).rows, 2, "csv");

    const large = XLSX.utils.book_new();
    const rows = Array.from({ length: spreadsheet.MAX_ROWS + 5 }, (_, i) => [`Item ${i}`, i + 1]);
    XLSX.utils.book_append_sheet(large, XLSX.utils.aoa_to_sheet(rows), "Muitas");
    let failure = "";
    try {
      spreadsheet.spreadsheetToText(new Uint8Array(XLSX.write(large, { type: "array", bookType: "xlsx" })), { csv: false });
    } catch (error) {
      failure = error instanceof spreadsheet.SpreadsheetError ? error.reason : "other";
    }
    assertEqual(failure, "too_large", "row limit");
  });

  await test(suite, "webhook: filters event, private chat and fromMe", () => {
    assertEqual(parseMessagesUpsert({ event: "connection.update", data: {} }), { kind: "skip", reason: "irrelevant_event" }, "event");
    assertEqual(parseMessagesUpsert(upsert({ conversation: "oi" }, { remoteJid: "5511@s.whatsapp.net" })), { kind: "skip", reason: "not_group" }, "private chat");
    assertEqual(parseMessagesUpsert(upsert({ conversation: "oi" }, { fromMe: true })), { kind: "skip", reason: "from_me" }, "fromMe");
    assertEqual(
      parseMessagesUpsert(upsert({ conversation: "oi" }, { fromMe: true }), { acceptOwn: true }).kind,
      "message",
      "fromMe accepted only when requested (local test)",
    );
    assertEqual(
      parseMessagesUpsert(upsert({ conversation: "oi" }, { remoteJid: "5511999999999@s.whatsapp.net", fromMe: true }), { acceptOwn: true }),
      { kind: "skip", reason: "not_group" },
      "private chat still ignored",
    );
    assertEqual(parseMessagesUpsert("lixo"), { kind: "skip", reason: "invalid_payload" }, "invalid payload");
  });

  await test(suite, "webhook: extracts text, audio, PDF and spreadsheet", () => {
    const text = parseMessagesUpsert(upsert({ extendedTextMessage: { text: "Chegou o porcelanato" } }));
    assert(text.kind === "message", "text should be processed");
    assertEqual(
      [text.groupJid, text.mediaType, text.text, text.sender, text.media],
      [GROUP, "text", "Chegou o porcelanato", "Carlos Pedreiro", null],
      "text",
    );

    const audio = parseMessagesUpsert(upsert({ audioMessage: { mimetype: "audio/ogg; codecs=opus" } }));
    assert(audio.kind === "message", "audio should be processed");
    assertEqual([audio.mediaType, audio.media?.mimeType], ["audio", "audio/ogg; codecs=opus"], "audio");

    const pdf = parseMessagesUpsert(
      upsert({ documentWithCaptionMessage: { message: { documentMessage: { mimetype: "application/pdf", caption: "NF", fileName: "nf.pdf" } } } })
    );
    assert(pdf.kind === "message", "PDF should be processed");
    assertEqual([pdf.mediaType, pdf.text], ["document", "Arquivo: nf.pdf\nNF"], "pdf");

    const doc = parseMessagesUpsert(upsert({ documentMessage: { mimetype: "application/msword" } }));
    assertEqual(doc, { kind: "skip", reason: "unsupported_document" }, "doc (old Word)");

    const docx = parseMessagesUpsert(upsert({ documentMessage: { mimetype: "application/octet-stream", fileName: "Ata.docx" } }));
    assert(docx.kind === "message", "docx should be processed");
    assertEqual(docx.media?.mimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx mime");

    const xlsx = parseMessagesUpsert(
      upsert({ documentMessage: { mimetype: "application/octet-stream", fileName: "Materiais.xlsx", caption: "lista nova" } }),
    );
    assert(xlsx.kind === "message", "spreadsheet should be processed");
    assertEqual(
      [xlsx.mediaType, xlsx.fileName, xlsx.media?.mimeType],
      ["document", "Materiais.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      "spreadsheet",
    );
  });

  await test(suite, "group link code: extracts, normalizes and rejects ambiguous ones", () => {
    assertEqual(extractLinkCode("OBRA-7K2Q9X"), "OBRA-7K2Q9X", "bare code");
    assertEqual(extractLinkCode("Vinculando: obra-7k2q9x ok"), "OBRA-7K2Q9X", "lowercase in the middle of the text");
    assertEqual(extractLinkCode("OBRA-7K2Q0X"), null, "0 is not part of the alphabet");
    assertEqual(extractLinkCode("OBRA-7K2Q9XY"), null, "7 characters");
    assertEqual(extractLinkCode("Bom dia"), null, "no code");
    assertEqual(extractLinkCode(null), null, "no text");
  });

  await test(suite, "parses a value typed in pt-BR", () => {
    assertEqual(parseDecimalInput("1.250,50"), 1250.5, "1.250,50");
    assertEqual(parseDecimalInput("R$ 80"), 80, "R$ 80");
    assertEqual(parseDecimalInput("99.9"), 99.9, "99.9");
    assertEqual(parseDecimalInput("abc"), null, "abc");
  });

  await test(suite, "usage record: tokens per modality, audio, cache and thinking", () => {
    const record = usageRecord(
      "classification",
      "gemini-x",
      {
        promptTokenCount: 2500,
        cachedContentTokenCount: 1000,
        candidatesTokenCount: 300,
        thoughtsTokenCount: 120,
        promptTokensDetails: [
          { modality: MediaModality.TEXT, tokenCount: 1540 },
          { modality: MediaModality.AUDIO, tokenCount: 960 },
        ],
      },
      1234.6,
      true,
    );
    assertEqual(
      [record.inputTokens, record.cachedTokens, record.audioTokens, record.outputTokens, record.thinkingTokens, record.latencyMs],
      [2500, 1000, 960, 300, 120, 1235],
      "counts",
    );
    assertEqual(record.inputByModality, { TEXT: 1540, AUDIO: 960 }, "per modality");
    const empty = usageRecord("list", "gemini-x", undefined, -5, false);
    assertEqual([empty.inputTokens, empty.audioTokens, empty.latencyMs, empty.ok], [0, 0, 0, false], "missing metadata");
  });
}

// ---------------------------------------------------------------------------
// Live suite (real Gemini)
// ---------------------------------------------------------------------------

/** Monday, 2026-12-07, 10:00 in São Paulo. "sexta" → 2026-12-11. */
const REFERENCE_NOW = new Date("2026-12-07T13:00:00.000Z");

interface LiveCase {
  name: string;
  text: string;
  check: (extraction: Extraction) => void;
}

/** The message's single event (fails if there are zero or more than one). */
function single(e: Extraction): Extraction["events"][number] {
  assertEqual(e.events.map((event) => event.event_type).length, 1, "number of events");
  const [event] = e.events;
  assert(event !== undefined, "event");
  return event;
}

const LIVE_CASES: LiveCase[] = [
  {
    name: "noise → no event",
    text: "Bom dia pessoal 👍👍",
    check: (e) => {
      assertEqual(e.events, [], "events");
      assertEqual(toExtractedEvents(e), [], "nothing persistable");
    },
  },
  {
    name: "bottleneck with a relative date → task that blocks a stage, due 2026-12-11",
    text: "Pessoal, o gesseiro precisa fechar o forro da sala até sexta, senão o eletricista não consegue passar a fiação.",
    check: (e) => {
      const event = single(e);
      assertEqual(event.event_type, "task", "event_type");
      assert(event.task !== null, "task filled");
      assertEqual(event.task.blocks_stage, true, "blocks_stage");
      assertEqual(event.task.due_date, "2026-12-11", "due_date");
      assert(event.task.affected_stage !== null, "affected_stage filled");
    },
  },
  {
    name: "expense → R$ 1.250,00 in material",
    text: "Paguei R$ 1.250,00 de cimento e areia na Casa do Construtor agora há pouco no pix.",
    check: (e) => {
      const event = single(e);
      assertEqual(event.event_type, "expense", "event_type");
      assert(event.expense !== null, "expense filled");
      assertEqual(event.expense.total_amount, 1250, "total_amount");
      assertEqual(event.expense.category, "material", "category");
    },
  },
  {
    name: "two subjects → 800 expense and task with the architect",
    text: "Comprei o cooktop por 800, mas tô esperando o retorno da arquiteta.",
    check: (e) => {
      assertEqual(e.events.map((event) => event.event_type), ["expense", "task"], "types");
      assertEqual(e.events[0]?.expense?.total_amount, 800, "cooktop amount");
      assert(/arquitet/i.test(JSON.stringify(e.events[1]?.task)), "task mentions the architect");
    },
  },
  {
    name: "one purchase with several items → a single expense",
    text: "Paguei R$ 640 na Leroy: 10 sacos de argamassa, 2 baldes e uma desempenadeira.",
    check: (e) => {
      const event = single(e);
      assertEqual(event.event_type, "expense", "event_type");
      assertEqual(event.expense?.total_amount, 640, "total_amount");
    },
  },
  {
    name: "list in text → materials_list with quantities",
    text: "Lista pra hidráulica:\n- 12 barras de tubo PVC 25mm\n- 20 joelhos 90° 25mm\n- 2 registros de gaveta 3/4",
    check: (e) => {
      const event = single(e);
      assertEqual(event.event_type, "materials_list", "event_type");
      assert(event.materials_list !== null, "list filled");
      assertEqual(event.materials_list.items.map((i) => i.quantity), [12, 20, 2], "quantities");
    },
  },
];

const EXPENSE_ITEM_LIVE = "expense linked to a list item → suggests the 60x60 porcelain tile";

async function liveSuite(live: boolean, requireLive: boolean): Promise<void> {
  const suite = "live";
  const names = [...LIVE_CASES.map((liveCase) => liveCase.name), EXPENSE_ITEM_LIVE];
  if (!live || !process.env.GEMINI_API_KEY) {
    const reason = !live ? "calls Gemini (paid): run npm run test:live" : "GEMINI_API_KEY missing";
    for (const name of names) {
      if (requireLive) outcomes.push({ suite, name, status: "fail", detail: reason });
      else skip(suite, name, reason);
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
      // extractEvent already validates with Zod; revalidate explicitly for the report.
      const reparsed = ExtractionSchema.safeParse(extraction);
      assert(reparsed.success, `schema: ${reparsed.success ? "" : z.prettifyError(reparsed.error)}`);
      try {
        liveCase.check(reparsed.data);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new AssertionError(`${message}\n      output: ${JSON.stringify(reparsed.data)}`);
      }
    });
  }

  await test(suite, EXPENSE_ITEM_LIVE, async () => {
    const pending = [
      { id: "cabo", description: "Cabo flexível 2,5mm", quantity: 100, unit: "m" },
      { id: "porc60", description: "Porcelanato 60x60 acetinado", quantity: 38, unit: "m²" },
      { id: "porc90", description: "Porcelanato 90x90 polido", quantity: 12, unit: "m²" },
      { id: "arg", description: "Argamassa AC-III", quantity: 20, unit: "sc" },
    ];
    const expense = { description: "Porcelanato 60x60, 38 m²", total_amount: 4380.9, payee: "Leroy Merlin" };
    const candidates = candidatesForExpense(expense.description, pending);
    const items = await suggestExpenseItems({ ai, model: env.GEMINI_MODEL, expense, candidates });
    assertEqual(items, ["porc60"], "suggested items");
  });
}

// ---------------------------------------------------------------------------
// Run and report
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
      console.log(`\n${currentSuite === "live" ? `Live suite (Gemini ${process.env.GEMINI_MODEL || "gemini-3.5-flash"})` : "Offline suite"}`);
    }
    const detail = outcome.detail ? `  (${outcome.detail})` : "";
    console.log(`  ${symbol[outcome.status]} ${outcome.name}${detail}`);
  }

  const count = (status: Outcome["status"]) => outcomes.filter((o) => o.status === status).length;
  console.log(`\nResult: ${count("pass")} passed, ${count("fail")} failed, ${count("skip")} skipped`);
  if (count("fail") > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
