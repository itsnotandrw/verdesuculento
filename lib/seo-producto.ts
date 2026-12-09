/**
 * Título, descripción y preguntas frecuentes de una ficha de producto para buscadores. Funciones puras: se usan en el
 * servidor (metadata, datos estructurados y el texto visible de la ficha).
 */
import { SEO_PRODUCTOS } from '@/data/seo-productos';
import type { Product } from '@/types';

const TIPO_POR_CATEGORIA: Record<string, string> = {
  berries: 'Planta de Berries',
  citricos: 'Árbol Cítrico',
  'frutales-calido': 'Planta Frutal de Clima Cálido',
  'frutales-exoticos': 'Planta Frutal Exótica',
  'frutales-frio': 'Árbol Frutal de Clima Frío',
  suculentas: 'Suculentas y Cactus',
  agroinsumos: 'Insumo Agrícola',
  especias: 'Planta de Especia',
};

const FRASE_POR_CATEGORIA: Record<string, string> = {
  berries: 'Frutal de clima frío o de altura, listo para sembrar en maceta o en la huerta.',
  citricos: 'Árbol cítrico listo para sembrar en tu finca, patio o jardín.',
  'frutales-calido': 'Árbol frutal para clima cálido, listo para sembrar.',
  'frutales-exoticos': 'Frutal exótico de clima cálido para tu finca o jardín.',
  'frutales-frio': 'Árbol frutal para clima templado a frío, ideal en zonas andinas.',
  suculentas: 'Suculentas y cactus de bajo mantenimiento para interior y exterior.',
  agroinsumos: 'Insumo para mejorar el suelo y nutrir tus cultivos y macetas.',
  especias: 'Planta aromática o de especia para cultivar en casa.',
};

/** «2 Naranja Kumquat» → «Naranja Kumquat»; «Yaca O Jackfruit x2» → «Yaca O Jackfruit». Solo para productos sin título propio. */
function nombreLimpio(nombre: string): string {
  return nombre
    .replace(/^\s*\d+\s+/, '')
    .replace(/\b(pack|x)\s*\d+(\s*unidades)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Título de la ficha (sin la marca: el layout agrega « | Vivero Verde Suculento»). */
export function tituloSeo(p: Pick<Product, 'id' | 'name' | 'category'>): string {
  const propio = SEO_PRODUCTOS[p.id]?.titulo;
  if (propio) return propio;
  const tipo = TIPO_POR_CATEGORIA[p.category];
  const limpio = nombreLimpio(p.name);
  // Si el nombre ya es largo o ya dice qué es, no se le pega más.
  return tipo && limpio.length < 34 ? `${limpio} – ${tipo}` : limpio;
}

function recortar(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const corte = texto.slice(0, max - 1);
  return corte.slice(0, Math.max(corte.lastIndexOf(' '), 60)).replace(/[,.;:\s–-]+$/, '') + '…';
}

/** Descripción para Google (≤ 158 caracteres): qué es, para qué clima y que se envía a toda Colombia. */
export function descripcionSeo(p: Pick<Product, 'id' | 'name' | 'category' | 'altitud'>): string {
  const titulo = tituloSeo(p);
  const frase = SEO_PRODUCTOS[p.id]?.frase ?? FRASE_POR_CATEGORIA[p.category] ?? '';
  const alt = p.altitud ? ` Se da entre ${p.altitud.min.toLocaleString('es-CO')} y ${p.altitud.max.toLocaleString('es-CO')} msnm.` : '';
  const viva = ['agroinsumos'].includes(p.category) ? 'Envío a toda Colombia.' : 'Envío a toda Colombia con garantía de plantas vivas.';
  return recortar(`${titulo}. ${frase}${alt} ${viva}`, 158);
}

/** Nombre corto para frases («Granado Wonderful», «Uchuva»): el título hasta el paréntesis o el guion. */
export function nombreCorto(p: Pick<Product, 'id' | 'name' | 'category'>): string {
  return tituloSeo(p).split(/\s[–(]|\sx\d|:/)[0].replace(/^\d+\s+Plantas?\s+de\s+/i, '').replace(/^Planta de\s+/i, '').trim() || p.name;
}

export interface PreguntaSeo {
  pregunta: string;
  respuesta: string;
}

/** Preguntas que la gente hace antes de comprar una planta, respondidas con los datos reales de la ficha. */
export function preguntasSeo(p: Product): PreguntaSeo[] {
  // Los insumos, los kits y las materas no tienen clima ni altura: las preguntas no aplicarían.
  if (p.category === 'agroinsumos' || /^(Kit|\d+\s+Materas|Suculentas? )/i.test(tituloSeo(p))) return [];
  const nombre = nombreCorto(p);
  const s = p.specs;
  const lista: PreguntaSeo[] = [];
  const clima = p.altitud
    ? `Se adapta a alturas entre ${p.altitud.min.toLocaleString('es-CO')} y ${p.altitud.max.toLocaleString('es-CO')} metros sobre el nivel del mar.`
    : s.clima ? `${s.clima.replace(/\.$/, '')}.` : '';
  if (clima) lista.push({ pregunta: `¿En qué clima se da ${nombre}?`, respuesta: clima });
  if (s.sol || s.riego) lista.push({ pregunta: `¿Cuánta luz y agua necesita ${nombre}?`, respuesta: [s.sol && `Luz: ${s.sol.toLowerCase()}.`, s.riego && `Riego: ${s.riego.toLowerCase()}.`].filter(Boolean).join(' ') });
  if (s.produccion && s.produccion.length > 2) lista.push({ pregunta: `¿Cuánto tarda en producir ${nombre}?`, respuesta: `Producción: ${s.produccion.replace(/\.$/, '')}. Puede variar con el clima, la altura y el manejo.` });
  if (s.altura) lista.push({ pregunta: `¿De qué tamaño llega la planta?`, respuesta: `${s.altura.replace(/\.$/, '')}.` });
  lista.push({ pregunta: '¿Hacen envíos a toda Colombia?', respuesta: 'Sí. Enviamos a toda Colombia con transportadora y puedes seguir tu pedido con el número de guía. Si la transportadora te llama, recibe las plantas el mismo día para que lleguen en su mejor estado.' });
  return lista;
}
