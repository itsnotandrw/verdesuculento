/**
 * Modelo de dominio del pedido.
 *
 * Un pedido tiene **dos máquinas de estado enlazadas** (pago y envío) y un
 * estado agregado que resume ambas para la UI. El evento que las conecta es la
 * confirmación del pago: ninguna guía se crea sin dinero asegurado.
 *
 *   pago:   pending → in_review → approved | declined | expired
 *   envío:  not_created → created → picked_up → in_transit → out_for_delivery
 *                       → delivered | incident | returned
 */

/** WOMPI = pago en línea con Wompi (tarjeta, PSE, Nequi, Bancolombia…) en su página segura. */
export type PaymentMethodId = 'BREB' | 'WOMPI' | 'NEQUI' | 'PSE' | 'CARD' | 'COD';

export type PaymentStatus =
  | 'pending'
  /** Solo flujo manual: el cliente declara haber pagado, falta ver el abono. */
  | 'in_review'
  | 'approved'
  | 'declined'
  | 'expired'
  | 'refunded';

export type ShipmentStatus =
  | 'not_created'
  | 'created'
  | 'picked_up'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'incident'
  | 'returned';

/** Estado agregado: lo único que la UI necesita mirar. */
export type OrderStatus =
  | 'awaiting_payment'
  | 'payment_in_review'
  | 'paid'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'expired';

export interface OrderCustomer {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  documento?: string;
}

export interface OrderAddress {
  departamento: string;
  ciudad: string;
  direccion: string;
  barrio?: string;
  codigoPostal?: string;
  notas?: string;
}

export interface OrderLine {
  productId: string;
  name: string;
  color: string;
  size: string;
  qty: number;
  /** Precio unitario cobrado (ya con la campaña vigente, si había una). */
  unitPrice: number;
  /** Precio de lista, solo si una campaña lo rebajó. */
  listPrice?: number;
  /** Nombre corto de la campaña aplicada (p. ej. "Black Friday"). */
  promo?: string;
  /** Peso del paquete declarado en ML, por unidad. */
  weightGrams: number;
  /** Medidas del paquete por unidad (cm), tomadas del producto al crear el pedido. */
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
}

export interface OrderPayment {
  /** Id del adaptador que la creó: 'breb-manual' | 'wompi' | 'cod'. */
  provider: string;
  method: PaymentMethodId;
  status: PaymentStatus;
  /**
   * Referencia única **por intento de pago**, no por pedido: si el cliente
   * reintenta, nace una referencia nueva. Es la que el cliente escribe en la
   * transferencia y la que buscamos en el extracto.
   */
  reference: string;
  /** Id de la transacción en la pasarela (nulo en el flujo manual). */
  intentId?: string;
  amount: number;
  /** Cuándo el cliente dijo "ya pagué" (flujo manual). No prueba nada. */
  declaredAt?: string;
  /** Cuándo se confirmó el dinero de verdad. */
  approvedAt?: string;
  /** Quién lo verificó a mano, si aplica. */
  verifiedBy?: string;
  notes?: string;
}

export interface OrderShipment {
  provider: string;
  status: ShipmentStatus;
  carrier: string;
  service: string;
  cost: number;
  trackingNumber: string;
  labelUrl?: string;
  /** Recogida a domicilio agendada con la transportadora. */
  pickup?: { number: string; date: string; timeFrom: string; timeTo: string; fee?: number; requestedAt: string; requestedBy: string };
  /** Monto a recaudar si es contra entrega. */
  codAmount?: number;
  /** Si el recaudo ya fue girado por el agregador. */
  codSettledAt?: string;
  createdAt: string;
  externalId?: string;
  /** Código de la transportadora en el proveedor, cuando la guía no salió de la cotización del pedido. */
  carrierCode?: string;
  /** La guía aparece cancelada en el proveedor: no sirve para rastrear y hay que registrar la nueva. */
  anulada?: boolean;
  /** Última vez que se consultó su estado en el proveedor. */
  consultadaAt?: string;
  /** Alguien del vivero movió el estado a mano: el seguimiento automático deja de tocar este envío hasta que se le devuelva. */
  manual?: { at: string; por: string };
  /**
   * Lo que la transportadora facturó de verdad al generar la guía, cuando el
   * proveedor lo informa. `cost` es lo que se le mostró al cliente y no
   * cambia; esto es para detectar si el precio se movió entre cotizar y
   * generar (no hay reserva de tarifa) — ver la nota en
   * lib/shipping/types.ts.
   */
  actualCost?: number;
}

export interface TrackingEvent {
  status: ShipmentStatus;
  description: string;
  occurredAt: string;
  location?: string;
}

/** Bitácora del pedido: qué pasó, cuándo y quién lo provocó. */
export interface OrderEvent {
  at: string;
  type: string;
  message: string;
  actor: 'cliente' | 'sistema' | 'admin' | 'webhook';
  meta?: Record<string, unknown>;
}

export interface Order {
  id: string;
  /** Código corto que ve el cliente: VS-A7K4M2. Es también la llave de acceso
   * a /pedido/[reference] — a propósito aleatorio e imposible de adivinar,
   * nunca lo vuelvas secuencial (cualquiera podría ver pedidos ajenos
   * cambiando el número en la URL). Para un identificador fácil de decir por
   * WhatsApp o de ordenar, usa `orderNumber`. */
  reference: string;
  /**
   * Número de pedido secuencial (1, 2, 3…), solo para uso humano/admin — no
   * es llave de acceso a nada, así que sí puede ser consecutivo sin riesgo.
   * `undefined` en pedidos creados antes de que este campo existiera.
   */
  orderNumber?: number;
  createdAt: string;
  updatedAt: string;
  /** Si no hay pago confirmado antes de esta fecha, el pedido expira. */
  expiresAt: string;

  status: OrderStatus;
  customer: OrderCustomer;
  address: OrderAddress;
  lines: OrderLine[];

  /** Suma de las líneas, ya con campañas, antes del cupón. */
  subtotal: number;
  shippingCost: number;
  /** Descuento de ENVÍO (cotización de lista menos la cobrada). */
  discount: number;
  /** Descuento del cupón sobre los productos. */
  couponDiscount?: number;
  coupon?: { id: string; code: string; pct: number };
  total: number;

  /** Cotización elegida en el checkout, congelada al crear el pedido. */
  selectedQuote: {
    id: string;
    provider: string;
    carrier: string;
    service: string;
    cost: number;
    etaLabel: string;
  };

  payment: OrderPayment;
  shipment?: OrderShipment;
  /** Guías que se anularon antes de generar otra (queda el rastro: nunca se borra una guía sin dejar constancia). */
  guiasAnuladas?: Array<{ trackingNumber: string; carrier: string; cancelledAt: string; cancelledBy: string; balanceReturned?: boolean }>;
  tracking: TrackingEvent[];
  timeline: OrderEvent[];

  /** Ids de webhook ya procesados. Base de la idempotencia. */
  processedEventIds: string[];
  /** Regalos por valor de compra: se empacan con el pedido, no se cobran ni cuentan en el peso del envío. */
  regalos?: Array<{ productId: string; name: string }>;
  /** Pedidos del 30-dic-2026, cuando había un solo regalo. */
  regalo?: { productId: string; name: string };
  /** Algo raro que una persona debe revisar (pago anulado, monto distinto…). Se ve en rojo en el panel. */
  alerta?: string;
  /** Pedido de ensayo: no cuenta en métricas ni para el cupón de primera compra, y es el único que se puede eliminar. */
  esPrueba?: boolean;
  /** Al vencer ya devolvió sus unidades apartadas y el uso del cupón (para no devolverlos dos veces). */
  reservaDevuelta?: boolean;
  /** Se pagó cuando ya no quedaban unidades: la guía no se genera sola, la decide una persona. */
  sinExistencias?: boolean;
  /**
   * Identificadores del navegador para contar la compra en la API de conversiones de Meta. Solo existe si quien compró
   * no rechazó las cookies de anuncios; sin esto no se envía nada de esa persona a Meta.
   */
  atribucion?: { fbp?: string; fbc?: string; ip?: string; userAgent?: string };
  /** Cuándo se envió la compra a Meta (para no enviarla dos veces). */
  metaCompraEnviada?: string;
}

export interface CreateOrderInput {
  customer: OrderCustomer;
  address: OrderAddress;
  lines: Array<{
    productId: string;
    color: string;
    size: string;
    qty: number;
  }>;
  quoteId: string;
  method: PaymentMethodId;
  /** Código de cupón escrito por el cliente (el servidor lo valida y calcula el descuento). */
  couponCode?: string;
}

/** Vista pública del pedido: lo que puede leer cualquiera con la referencia. */
export interface PublicOrder {
  reference: string;
  createdAt: string;
  expiresAt: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethodId;
  paymentReference: string;
  shipmentStatus: ShipmentStatus;
  carrier?: string;
  trackingNumber?: string;
  etaLabel: string;
  total: number;
  subtotal: number;
  shippingCost: number;
  couponDiscount?: number;
  couponCode?: string;
  regalos?: string[];
  /** La guía anterior quedó cancelada y todavía no se registra la nueva. */
  guiaEnCambio?: boolean;
  /** Entrega el mismo día sin valor definido: el vivero lo confirma por WhatsApp (no es "gratis"). */
  envioPorConfirmar?: boolean;
  lines: Array<{ name: string; qty: number; unitPrice: number; listPrice?: number; promo?: string; color: string; size: string }>;
  destino: string;
  tracking: TrackingEvent[];
}

const ETIQUETAS_ESTADO: Record<OrderStatus, string> = {
  awaiting_payment: 'Esperando pago',
  payment_in_review: 'Verificando pago',
  paid: 'Pago confirmado',
  shipped: 'En camino',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

const ETIQUETAS_ENVIO: Record<ShipmentStatus, string> = {
  not_created: 'Pendiente de despacho',
  created: 'Guía generada',
  picked_up: 'Recogido por la transportadora',
  in_transit: 'En tránsito',
  out_for_delivery: 'En reparto',
  delivered: 'Entregado',
  incident: 'Con novedad',
  returned: 'Devuelto',
};

export function etiquetaEstado(status: OrderStatus): string {
  return ETIQUETAS_ESTADO[status] ?? status;
}

export function etiquetaEnvio(status: ShipmentStatus): string {
  return ETIQUETAS_ENVIO[status] ?? status;
}

/**
 * Igual que `etiquetaEstado`/`etiquetaEnvio`, pero corrige el texto para
 * pedidos de recoger en tienda: en la máquina de estados un pedido "listo
 * para recoger" es técnicamente `shipped`/`created` (las mismas etiquetas
 * que "en camino"/"guía generada" de un envío real) — decirle eso al
 * cliente cuando en realidad está esperando en el mostrador confunde más de
 * lo que ayuda. No se creó un estado nuevo para esto a propósito: es
 * un caso de presentación, no una rama nueva de la máquina de estados.
 */
export function etiquetaEstadoPedido(order: Pick<Order, 'status' | 'shipment'> & { payment?: Pick<Order['payment'], 'method'> }): string {
  if (order.payment?.method === 'COD' && order.status === 'paid' && !order.shipment) return 'Contra entrega por confirmar';
  if (order.shipment?.provider === 'pickup') {
    if (order.status === 'shipped') return 'Listo para recoger';
    if (order.status === 'delivered') return 'Recogido';
  }
  // Una guía recién generada todavía no ha salido: decir «En camino» confunde al operador y al comprador.
  if (order.status === 'shipped' && order.shipment?.anulada) return 'Guía por cambiar';
  if (order.status === 'shipped' && order.shipment?.status === 'created') return order.shipment.provider === 'local' ? 'Por entregar' : 'Por recoger';
  return etiquetaEstado(order.status);
}

export function etiquetaEnvioPedido(shipment: OrderShipment): string {
  if (shipment.anulada) return 'Guía cancelada';
  if (shipment.provider === 'pickup') {
    if (shipment.status === 'created') return 'Listo para recoger';
    if (shipment.status === 'delivered') return 'Recogido';
  }
  return etiquetaEnvio(shipment.status);
}

/** Recalcula el estado agregado a partir de las dos máquinas de estado. */
export function derivarEstado(payment: OrderPayment, shipment?: OrderShipment): OrderStatus {
  if (shipment?.status === 'delivered') return 'delivered';
  if (shipment && shipment.status !== 'not_created') return 'shipped';

  switch (payment.status) {
    case 'approved':
      return 'paid';
    case 'in_review':
      return 'payment_in_review';
    case 'declined':
      return 'cancelled';
    case 'expired':
      return 'expired';
    default:
      // Contra entrega no espera pago online: el dinero lo asegura el recaudo.
      return payment.method === 'COD' ? 'paid' : 'awaiting_payment';
  }
}

export const regalosDelPedido = (o: Pick<Order, 'regalos' | 'regalo'>) => o.regalos ?? (o.regalo ? [o.regalo] : []);

export function toPublicOrder(order: Order): PublicOrder {
  return {
    reference: order.reference,
    createdAt: order.createdAt,
    expiresAt: order.expiresAt,
    status: order.status,
    paymentStatus: order.payment.status,
    paymentMethod: order.payment.method,
    paymentReference: order.payment.reference,
    shipmentStatus: order.shipment?.status ?? 'not_created',
    carrier: order.shipment?.carrier,
    trackingNumber: order.shipment?.anulada ? undefined : order.shipment?.trackingNumber,
    guiaEnCambio: order.shipment?.anulada || undefined,
    etaLabel: order.selectedQuote.etaLabel,
    total: order.total,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    couponDiscount: order.couponDiscount,
    couponCode: order.coupon?.code,
    regalos: regalosDelPedido(order).map((r) => r.name),
    envioPorConfirmar: order.selectedQuote.provider === 'local' && order.selectedQuote.cost === 0,
    lines: order.lines.map((l) => ({
      name: l.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      listPrice: l.listPrice,
      promo: l.promo,
      color: l.color,
      size: l.size,
    })),
    destino: `${order.address.ciudad}, ${order.address.departamento}`,
    tracking: order.tracking,
  };
}
