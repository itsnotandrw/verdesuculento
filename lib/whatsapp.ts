/**
 * Clics a WhatsApp: desde qué página y botón salen, y el mensaje que llega ya escrito para que el vivero sepa que
 * el cliente viene de la web y qué estaba mirando. Sin dependencias: lo usan el navegador y el servidor.
 */

export const PAGINAS_WA = {
  inicio: 'Inicio',
  producto: 'Publicación',
  categoria: 'Categoría u ofertas',
  carrito: 'Carrito',
  pago: 'Formulario de pago',
  pedido: 'Página del pedido',
  otra: 'Otras páginas',
} as const;
export type PaginaWa = keyof typeof PAGINAS_WA;

export const BOTONES_WA = {
  flotante: 'Botón flotante',
  panel: 'Panel de ayuda (después de ver respuestas)',
  pie: 'Pie de página',
  contenido: 'Botón dentro de la página',
} as const;
export type BotonWa = keyof typeof BOTONES_WA;

export function paginaWa(ruta: string): PaginaWa {
  if (ruta === '/') return 'inicio';
  if (ruta.startsWith('/producto/')) return 'producto';
  if (ruta.startsWith('/catalogo') || ruta.startsWith('/ofertas')) return 'categoria';
  if (ruta.startsWith('/carrito')) return 'carrito';
  if (ruta.startsWith('/checkout')) return 'pago';
  if (ruta.startsWith('/pedido/')) return 'pedido';
  return 'otra';
}

const SALUDO = 'Hola, vengo de la página web.';

interface Contexto {
  /** Dirección sin parámetros (no se manda el rastro del anuncio). */
  origen: string;
  ruta: string;
  /** Título principal de la página (nombre del producto o de la categoría). */
  titulo?: string;
  /** Texto que ya traía el botón (p. ej. compras al por mayor). */
  textoPrevio?: string;
  carrito?: Array<{ nombre: string; cantidad: number }>;
}

export function mensajeWa({ origen, ruta, titulo, textoPrevio, carrito = [] }: Contexto): string {
  const previo = textoPrevio?.replace(/^\s*hola[,.!]?\s*/i, '').trim();
  if (previo) return `${SALUDO} ${previo.charAt(0).toUpperCase()}${previo.slice(1)}`;
  const pagina = paginaWa(ruta);
  const nombre = titulo?.replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
  if (pagina === 'producto' && nombre) return `${SALUDO} Me interesa: ${nombre} ${origen}${ruta}`;
  if (pagina === 'categoria' && nombre) return `${SALUDO} Estoy viendo ${nombre}: ${origen}${ruta}`;
  if (pagina === 'pedido') return `${SALUDO} Tengo una consulta sobre mi pedido ${ruta.split('/')[2]}.`;
  if ((pagina === 'carrito' || pagina === 'pago') && carrito.length > 0) {
    const lista = carrito.slice(0, 5).map((p) => `${p.cantidad} × ${p.nombre}`).join(', ');
    const resto = carrito.length > 5 ? ` y ${carrito.length - 5} más` : '';
    return `${SALUDO} Estoy haciendo una compra y tengo una duda. Mi carrito: ${lista}${resto}.`;
  }
  return `${SALUDO} Quisiera más información.`;
}
