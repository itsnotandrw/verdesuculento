/**
 * En qué va cada pedido y qué toca hacer. Funciones puras para la bandeja del panel.
 */

export interface Pedido {
  id: string;
  reference: string;
  orderNumber: number | null;
  createdAt: string;
  status: string;
  statusLabel: string;
  cliente: string;
  email: string;
  telefono: string;
  esRecogerEnTienda: boolean;
  destino: string;
  direccion: string;
  total: number;
  shippingCost: number;
  regalos: string[];
  /** Parte del envío que paga el vivero. */
  apoyoEnvio: number;
  /** Transportadora que eligió el cliente al comprar. */
  envioElegido: string;
  metodo: string;
  pagoEstado: string;
  pagoReferencia: string;
  declaradoEn?: string;
  verificadoPor?: string;
  alerta?: string | null;
  esPrueba: boolean;
  envio: {
    carrier: string;
    carrierCode?: string;
    trackingNumber: string;
    status: string;
    statusLabel: string;
    anulada?: boolean;
    /** Movido a mano: el seguimiento automático no lo toca. */
    manual?: { at: string; por: string };
    creadaAt: string;
    consultadaAt?: string;
    ultimo?: { description: string; occurredAt: string };
    codAmount?: number;
    codSettledAt?: string;
    labelUrl?: string;
    cost?: number;
    actualCost?: number;
    proveedor?: string;
    puedeModificar?: boolean;
    pickup?: { number: string; date: string; timeFrom: string; timeTo: string };
  } | null;
  lineas: Array<{ name: string; qty: number; unitPrice: number }>;
  timeline: Array<{ at: string; message: string }>;
}

export type Tono = 'ok' | 'warn' | 'bad' | 'info' | '';

const cerrado = (p: Pedido) => p.status === 'cancelled' || p.status === 'expired';
const porRecoger = (p: Pedido) => p.status === 'shipped' && p.envio?.status === 'created' && !p.envio.anulada;
const conProblema = (p: Pedido) => !cerrado(p) && Boolean(p.alerta || p.envio?.anulada || p.envio?.status === 'incident' || p.envio?.status === 'returned');
/** Lo que espera que alguien del vivero haga algo. */
const porHacer = (p: Pedido) => !cerrado(p) && (p.status === 'payment_in_review' || p.status === 'paid' || porRecoger(p) || conProblema(p));

export const FILTROS: Array<{ id: string; label: string; urge?: boolean; incluye: (p: Pedido) => boolean }> = [
  { id: 'todos', label: 'Todos', incluye: () => true },
  { id: 'hacer', label: 'Por hacer', urge: true, incluye: porHacer },
  { id: 'verificar', label: 'Esperando pago', incluye: (p) => p.status === 'awaiting_payment' || p.status === 'payment_in_review' },
  { id: 'camino', label: 'En camino', incluye: (p) => p.status === 'shipped' && !porRecoger(p) && !p.envio?.anulada },
  { id: 'entregados', label: 'Entregados', incluye: (p) => p.status === 'delivered' },
  { id: 'cerrados', label: 'Cancelados', incluye: cerrado },
  { id: 'pruebas', label: 'Pruebas', incluye: () => true },
];

/** Los pedidos de prueba solo salen en su propia pestaña; las demás muestran pedidos reales. */
export function delFiltro(lista: Pedido[], id: string): Pedido[] {
  const f = FILTROS.find((x) => x.id === id) ?? FILTROS[0];
  return lista.filter((p) => (id === 'pruebas' ? p.esPrueba : !p.esPrueba && f.incluye(p)));
}

export const ORDENES = [
  { id: 'nuevos', label: 'Más nuevos primero' },
  { id: 'viejos', label: 'Más viejos primero' },
  { id: 'valor', label: 'Mayor valor primero' },
] as const;
export type Orden = (typeof ORDENES)[number]['id'];

export function ordenar(lista: Pedido[], orden: Orden): Pedido[] {
  return [...lista].sort((a, b) =>
    orden === 'valor' ? b.total - a.total || b.createdAt.localeCompare(a.createdAt)
      : orden === 'viejos' ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt));
}

export function hace(iso: string, ahora: number): string {
  const s = Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 1000));
  if (s < 10) return 'ahora mismo';
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86_400);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Pasos de un pedido que va por transportadora o mensajería. `actual` = el que falta por cumplirse. */
export function pasos(p: Pedido): { etiquetas: string[]; actual: number } | null {
  if (cerrado(p)) return null;
  // En contra entrega el primer paso no es un pago: se cobra al entregar.
  const primero = p.metodo === 'COD' ? 'Pedido' : 'Pago';
  const etiquetas = p.esRecogerEnTienda ? [primero, 'Listo', 'Recogido'] : [primero, 'Guía', 'Recogido', 'En camino', 'Entregado'];
  const s = p.envio?.status;
  if (p.status === 'delivered') return { etiquetas, actual: etiquetas.length };
  if (p.pagoEstado !== 'approved' && !p.envio) return { etiquetas, actual: 0 };
  if (!p.envio || p.envio.anulada) return { etiquetas, actual: 1 };
  if (p.esRecogerEnTienda || s === 'created') return { etiquetas, actual: 2 };
  return { etiquetas, actual: s === 'picked_up' ? 3 : 4 };
}

export function situacion(p: Pedido, ahora: number): { tono: Tono; titulo: string; detalle: string } {
  const e = p.envio;
  if (p.status === 'cancelled') return { tono: '', titulo: 'Cancelado.', detalle: 'No hay nada que hacer.' };
  if (p.status === 'expired') return { tono: '', titulo: 'Venció sin pago.', detalle: 'No hay nada que hacer.' };
  if (e?.anulada) return { tono: 'bad', titulo: 'Registra la guía nueva:', detalle: `la ${e.trackingNumber} aparece cancelada.` };
  if (p.alerta) return { tono: 'bad', titulo: 'Revisar:', detalle: p.alerta };
  if (p.status === 'payment_in_review') return { tono: 'warn', titulo: 'Verifica el abono', detalle: `(referencia ${p.pagoReferencia}) y aprueba el pago, o ciérralo a mano si lo enviaste por fuera.` };
  if (p.status === 'awaiting_payment') return { tono: '', titulo: 'Esperando el pago', detalle: 'del cliente.' };
  if (p.status === 'delivered') return { tono: 'ok', titulo: 'Entregado.', detalle: e?.codAmount && !e.codSettledAt ? 'Falta que llegue el giro del recaudo.' : 'Todo listo.' };
  // Contra entrega: nunca se despacha sin hablar antes con quien pidió.
  if (!e && p.metodo === 'COD' && !p.esRecogerEnTienda) return { tono: 'warn', titulo: 'Confirma por WhatsApp', detalle: 'el pedido y la dirección; después genera la guía.' };
  if (!e) return { tono: 'warn', titulo: p.esRecogerEnTienda ? 'Prepara el pedido' : 'Genera la guía', detalle: 'para despachar.' };
  if (p.esRecogerEnTienda) return { tono: 'info', titulo: 'Espera al cliente', detalle: 'y márcalo cuando recoja.' };
  if (e.status === 'incident') return { tono: 'bad', titulo: 'Novedad en el envío:', detalle: e.ultimo?.description ?? 'habla con la transportadora.' };
  if (e.status === 'returned') return { tono: 'bad', titulo: 'Devuelto:', detalle: 'habla con el cliente.' };
  if (e.proveedor === 'local') return { tono: 'warn', titulo: 'Coordina el domicilio', detalle: 'con el cliente por WhatsApp.' };
  if (e.status === 'created') {
    const atrasado = ahora - new Date(e.creadaAt).getTime() > 86_400_000;
    const titulo = e.pickup ? 'Esperando la recogida' : 'Entrega el paquete:';
    const detalle = e.pickup ? `(${e.pickup.number}${e.pickup.date ? `, ${e.pickup.date}` : ''}).` : 'agenda la recogida o llévalo a un punto.';
    return { tono: atrasado ? 'bad' : 'warn', titulo, detalle: atrasado ? `${detalle} La guía se hizo ${hace(e.creadaAt, ahora)}.` : detalle };
  }
  return { tono: 'info', titulo: e.statusLabel + '.', detalle: e.ultimo?.description ?? `Va con ${e.carrier}.` };
}
