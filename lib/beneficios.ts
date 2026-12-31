/**
 * Regalos sorpresa y ayuda de envío por valor de compra. Se usan igual en el navegador (para mostrarlos) y en el
 * servidor (para aplicarlos). `compra` = productos con promociones, antes del cupón.
 */

/**
 * Regalos por compra, de menor a mayor. Mientras falta, el sitio solo dice «regalo sorpresa»; el nombre se revela al
 * desbloquearlo. No se cobran ni suman peso a la cotización: el envío cuesta lo mismo con regalo o sin él. La unidad se
 * descuenta del inventario de `productId`; si se agota, ese regalo deja de ofrecerse.
 */
export const REGALOS = [
  { desde: 100_000, productId: 'MCO1628491841', nombre: 'Micorrizas 500 g', frase: 'Para que tu planta enraíce mejor' },
  { desde: 300_000, productId: 'MCO1714726464', nombre: 'Suculenta de colección', frase: '¿Cuál te tocará? La descubres al abrir tu caja' },
] as const;

export const regalosDe = (compra: number) => REGALOS.filter((r) => compra >= r.desde);

/**
 * Ayuda de envío: el vivero paga la mitad solo donde el envío sale barato frente a la compra. Depende del costo real y no
 * de la ciudad: con plantas pesadas hasta una ciudad cercana sale cara. No se anuncia; aparece cuando aplica.
 */
export const AYUDA_ENVIO = { desde: 300_000, hastaParte: 0.15, paga: 0.5, tope: 25_000 };

/** Cuánto paga el vivero de un envío. */
export function ayudaEnvio(compra: number, costo: number): number {
  if (compra < AYUDA_ENVIO.desde || costo <= 0 || costo > compra * AYUDA_ENVIO.hastaParte) return 0;
  return Math.min(AYUDA_ENVIO.tope, Math.floor((costo * AYUDA_ENVIO.paga) / 100) * 100);
}
