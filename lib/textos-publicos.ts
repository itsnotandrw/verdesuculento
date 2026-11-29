/**
 * Limpieza de textos importados de Mercado Libre.
 *
 * La tienda NO ofrece envío gratis (decisión del cliente, ver lib/env.ts), pero varias publicaciones y preguntas
 * traídas de Mercado Libre lo prometen: el comprador ve un cobro que no esperaba y es publicidad engañosa. El
 * catálogo vive en Redis, así que se limpia al leerlo y no en data/catalog.ts. Si algún día se ofrece envío gratis,
 * hay que quitar estas dos funciones.
 */

const ENVIO_GRATIS = String.raw`env[ií]os?\s+(?:totalmente\s+|completamente\s+)?(?:gratis|gratuitos?)`;

/** Quita las promesas de envío gratis de un nombre, lema o descripción. */
export function sinEnvioGratis(texto: string): string {
  if (!texto || !new RegExp(ENVIO_GRATIS, 'i').test(texto)) return texto;
  return texto
    // La frase suelta «Incluye envío gratis hasta tu hogar.» se va completa.
    .replace(new RegExp(String.raw`^[ \t]*incluye ${ENVIO_GRATIS}[^\n]*(?:\n+|$)`, 'gim'), '')
    // «ENVIO GRATIS - 2 Galones…» al comienzo de una línea.
    .replace(new RegExp(String.raw`^[ \t]*${ENVIO_GRATIS}\s*[-–|:]\s*`, 'gim'), '')
    // « | Envío Gratis», « – Con Envío Gratis», « - ENVIO GRATIS A NIVEL NACIONAL».
    .replace(new RegExp(String.raw`[ \t]*(?:[-–|:,][ \t]*)?(?:\bcon[ \t]+)?\b${ENVIO_GRATIS}(?:[ \t]+a[ \t]+nivel[ \t]+nacional)?`, 'gi'), '')
    .trim();
}

/** Preguntas de otros compradores que no aplican a esta tienda: hablan de Mercado Libre o prometen algo gratis. */
export function preguntasVisibles<T extends { pregunta: string; respuesta: string }>(preguntas: T[] = []): T[] {
  return preguntas.filter((q) => !/mercado\s?libre|nercsdolibre|gratis|gratuit/i.test(`${q.pregunta} ${q.respuesta}`));
}
