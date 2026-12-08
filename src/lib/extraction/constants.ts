/** Enums do domínio, sem dependências (seguros para componentes client). */
/** Tipos de evento persistidos. Mensagem sem nada acionável não gera evento (lista vazia). */
export const TIPOS_EVENTO = ["pendencia", "gasto", "diario", "lista_materiais"] as const;
/** Uma mensagem pode tratar de vários assuntos; cada um vira um evento (limite contra saídas degeneradas). */
export const MAX_EVENTOS_POR_MENSAGEM = 5;
export const CATEGORIAS_GASTO = ["material", "mao_de_obra", "taxa_frete", "outros"] as const;
export const TIPOS_MIDIA = ["texto", "audio", "imagem", "documento"] as const;

export type TipoEventoAcionavel = (typeof TIPOS_EVENTO)[number];
export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number];
export type TipoMidia = (typeof TIPOS_MIDIA)[number];
