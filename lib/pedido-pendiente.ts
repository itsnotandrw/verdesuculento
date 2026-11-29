/**
 * El pedido que este navegador creó y todavía no ha pagado.
 *
 * El carrito NO se vacía al crear el pedido: quien se devuelve de la pasarela sin pagar lo sigue encontrando, con un
 * aviso para retomar el mismo pedido. Se descuenta del carrito cuando el pago queda aprobado (o, en transferencia,
 * cuando el cliente avisa que ya transfirió).
 */

export interface PedidoPendiente {
  ref: string;
  /** Referencia de pago: con ella se le pregunta el estado a la pasarela. */
  pagoRef: string;
  metodo: string;
  total: number;
  /** Lo que se pidió, para descontar solo eso aunque después se hayan agregado más cosas. */
  lineas: Array<{ k: string; q: number }>;
  t: number;
  /** El cliente cerró el aviso (el pedido se sigue vigilando). */
  oculto?: boolean;
}

export const CLAVE_PENDIENTE = 'verde-pedido-pendiente';
/** Un pedido sin pagar vence en 24 h; pasado este margen ya no se recuerda. */
const VIGENCIA_MS = 3 * 24 * 60 * 60 * 1000;

let enMemoria: PedidoPendiente | null = null; // respaldo si el navegador no deja guardar

export function interpretarPendiente(crudo: string | null): PedidoPendiente | null {
  if (!crudo) return null;
  try {
    const p = JSON.parse(crudo) as PedidoPendiente;
    if (!p || typeof p.ref !== 'string' || !/^[A-Z0-9-]{4,30}$/i.test(p.ref) || !Array.isArray(p.lineas) || !p.t || Date.now() - p.t > VIGENCIA_MS) return null;
    return p;
  } catch {
    return null;
  }
}

export function leerPendiente(): PedidoPendiente | null {
  try { return interpretarPendiente(localStorage.getItem(CLAVE_PENDIENTE)); } catch { return enMemoria; }
}

export function escribirPendiente(p: PedidoPendiente | null) {
  enMemoria = p;
  try {
    if (p) localStorage.setItem(CLAVE_PENDIENTE, JSON.stringify(p));
    else localStorage.removeItem(CLAVE_PENDIENTE);
  } catch { /* queda en memoria */ }
}

/** Qué hacer con el carrito según el estado del pedido. */
export function desenlace(estadoPago: string, estadoPedido?: string): 'pagado' | 'cerrado' | 'pendiente' {
  if (estadoPedido === 'cancelled' || estadoPedido === 'expired') return 'cerrado';
  if (estadoPago === 'approved' || estadoPago === 'in_review') return 'pagado';
  if (estadoPago === 'declined' || estadoPago === 'expired') return 'cerrado';
  return 'pendiente';
}
