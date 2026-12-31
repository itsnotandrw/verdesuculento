/**
 * Beneficios por valor de compra: regalo y apoyo al envío. Se usan igual en el navegador (para mostrarlos) y en el
 * servidor (para aplicarlos). `compra` = productos con promociones, antes del cupón.
 */

/** El vivero paga parte del envío por transportadora. El tope solo cuida envíos muy caros. */
export const APOYO_ENVIO = { activo: false, desde: 250_000, parte: 0.5, tope: 50_000 };

/** Envío gratis con la transportadora más barata; quien elige otra paga solo la diferencia. */
export const ENVIO_GRATIS = { activo: false, desde: 500_000 };

/** Regalo por compra. No se cobra ni suma peso a la cotización: el envío cuesta lo mismo con regalo o sin él. */
export const REGALO = { activo: true, desde: 100_000, productId: 'MCO1628491841', nombre: 'Micorrizas 500 g' };

/** Cuánto paga el vivero de un envío. `masBarato` = el precio más bajo entre las transportadoras cotizadas. */
export function apoyoEnvio(compra: number, costo: number, masBarato: number): number {
  if (ENVIO_GRATIS.activo && compra >= ENVIO_GRATIS.desde) return Math.min(costo, masBarato);
  if (!APOYO_ENVIO.activo || compra < APOYO_ENVIO.desde || costo <= 0) return 0;
  return Math.min(APOYO_ENVIO.tope, Math.floor((costo * APOYO_ENVIO.parte) / 100) * 100);
}

export const tieneRegalo = (compra: number) => REGALO.activo && compra >= REGALO.desde;
