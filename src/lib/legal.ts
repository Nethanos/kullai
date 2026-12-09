/**
 * Who answers for kullAi in the privacy policy and terms of use.
 * LGPD art. 9 requires the controller's identity and contact.
 */
export const LEGAL_ENTITY = {
  /** Razão social and trade name. */
  name: "Adeildo Pereira dos Santos Neto Ltda (Mustang Coding Studio)",
  cnpj: "62.464.274/0001-99",
  /** City/UF of the registered office, used for the venue clause of the terms. */
  city: "Recife/PE",
  /** Mailbox for data subject requests (LGPD art. 18) and for the encarregado. */
  privacyEmail: "privacidade@kullai.com.br",
  /** General support mailbox. */
  supportEmail: "contato@kullai.com.br",
} as const;

/** Date of the current version of both documents (YYYY-MM-DD). */
export const LEGAL_UPDATED_AT = "2026-12-09";
