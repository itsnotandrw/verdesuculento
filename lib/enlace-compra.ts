/**
 * Enlace de compra armado: el vivero elige los productos en el panel y manda el enlace por el chat; el cliente lo
 * abre con el carrito lleno. En la dirección solo van ids de producto, variedad, presentación y cantidad.
 *
 *   /compra?p=MCO123~0~0~2,MCO456~1~0~1&cupon=CODIGO
 */

export interface LineaEnlace {
  id: string;
  /** Posición de la variedad y de la presentación en la publicación. */
  color: number;
  talla: number;
  cantidad: number;
}

/** Productos distintos por enlace y unidades por producto: holgados a propósito (ventas por mayor, de 10 unidades en adelante). */
const MAX_LINEAS = 50;
export const MAX_CANTIDAD = 999;
export const CLAVE_ENLACE = 'verde-enlace';
/** Una compra hecha hasta una semana después de abrir el enlace se atribuye a él. */
export const VIGENCIA_ENLACE_MS = 7 * 24 * 60 * 60 * 1000;

export function crearEnlace(base: string, lineas: LineaEnlace[], cupon?: string): string {
  const p = lineas.slice(0, MAX_LINEAS).map((l) => [l.id, l.color, l.talla, l.cantidad].join('~')).join(',');
  const c = cupon?.trim() ? `&cupon=${encodeURIComponent(cupon.trim().toUpperCase())}` : '';
  return `${base.replace(/\/$/, '')}/compra?p=${p}${c}`;
}

export function leerEnlace(p: string, cupon = ''): { lineas: LineaEnlace[]; cupon: string } {
  const vistas = new Set<string>();
  const lineas = p.split(',').slice(0, MAX_LINEAS).flatMap((parte) => {
    const m = /^([A-Za-z0-9_-]{1,40})~(\d{1,2})~(\d{1,2})~(\d{1,3})$/.exec(parte.trim());
    if (!m || Number(m[4]) < 1 || Number(m[4]) > MAX_CANTIDAD) return [];
    const clave = `${m[1]}~${m[2]}~${m[3]}`;
    if (vistas.has(clave)) return [];
    vistas.add(clave);
    return [{ id: m[1], color: Number(m[2]), talla: Number(m[3]), cantidad: Number(m[4]) }];
  });
  const codigo = cupon.trim().toUpperCase();
  return { lineas, cupon: /^[A-Z0-9_-]{1,40}$/.test(codigo) ? codigo : '' };
}
