/**
 * Who answers for kullAi in the privacy policy and terms of use.
 * LGPD art. 9 requires the controller's identity and contact: fill these before publishing.
 */
export const LEGAL_ENTITY = {
  /** Razão social. */
  name: "kullAi Tecnologia Ltda.",
  cnpj: "00.000.000/0001-00",
  /** City/UF of the registered office, used for the venue clause of the terms. */
  city: "São Paulo/SP",
  /** Mailbox for data subject requests (LGPD art. 18) and for the encarregado. */
  privacyEmail: "privacidade@kullai.com.br",
  /** General support mailbox. */
  supportEmail: "contato@kullai.com.br",
  /** Name of the encarregado (DPO). */
  dpo: "Encarregado de dados do kullAi",
} as const;

/** Date of the current version of both documents (YYYY-MM-DD). */
export const LEGAL_UPDATED_AT = "2026-12-09";
