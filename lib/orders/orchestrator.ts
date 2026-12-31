/**
 * Orquestador de pedidos. SOLO SERVIDOR.
 *
 * Es la pieza que enlaza las dos máquinas de estado —pago y envío— y la única
 * autorizada a crear guías. Todo lo demás (rutas de API, webhooks, panel de
 * administración) delega aquí.
 *
 * Invariantes que este archivo garantiza:
 *
 *   1. **Ninguna guía sin dinero asegurado.** Solo `aprobarPago()` y el contra
 *      entrega con cobertura confirmada llegan a `crearGuia()`. La redirección
 *      del navegador jamás confirma nada.
 *   2. **Idempotencia doble.** El webhook de pago puede repetirse: la guía se
 *      crea una sola vez porque se condiciona a `!order.shipment`. El de envío
 *      también: los `eventId` procesados quedan guardados en el pedido.
 *   3. **El precio lo pone el servidor.** El navegador manda ids de producto y
 *      de cotización; los montos se recalculan aquí contra el catálogo. Un
 *      total manipulado en el cliente no tiene efecto.
 *   4. **Nada se aprueba solo en el flujo manual.** "Ya pagué" deja el pedido
 *      en `in_review`, nunca en `approved`.
 */

import { getProductById } from '@/lib/catalog/store';
import { aplicarCupon, precioProducto } from '@/lib/promo-precios';
import { campanasVigentes } from '@/lib/promo-servidor';
import { tomarCandado } from '@/lib/orders/candado';
import { liberar as liberarInventario, obtenerStock, reservar as reservarInventario } from '@/lib/inventario';
import { regalosDe } from '@/lib/beneficios';
import { toCents } from '@/lib/money';
import { transaccionesPorReferencia, wompiProvider } from '@/lib/payments/providers/wompi';
import { liberarUsoCupon, reservarUsoCupon } from '@/lib/promotions-store';
import { getPromoConfig } from '@/lib/promotions-store';
import { nuevaReferenciaPago, nuevaReferenciaPedido, nuevoOrderId } from '@/lib/ids';
import { env } from '@/lib/env';
import { paymentProviderById, paymentProviderFor, type PaymentContext } from '@/lib/payments';
import type { PaymentIntent } from '@/lib/payments/types';
import { armarPaquete, logisticaDe, resolverCotizacion, shippingProvider } from '@/lib/shipping';
import { pesoFacturableKg } from '@/lib/shipping/zonas';
import type { ShippingQuote } from '@/lib/shipping/types';
import { almacenamiento, orders, pedidosVencidos, registrar } from './store';
import { correoComprobante, correoEnvio, correoPedidoRecibido, enviarSinFallar } from './correos';
import { enviarCompraMeta } from '@/lib/meta-capi';
import { esTransportadoraRetirada } from '@/lib/shipping/constants';
import {
  derivarEstado,
  type CreateOrderInput,
  type Order,
  type OrderLine,
  type PaymentMethodId,
  type ShipmentStatus, etiquetaEnvio, regalosDelPedido,
} from './types';

const AVISO_RETIRADA = 'El cliente eligió';

/** Aparta el inventario del pedido. Un regalo nunca impide la compra: si no alcanza, se sigue sin él. */
async function apartarConRegalos(o: Pick<Order, 'lines' | 'regalos' | 'regalo'>) {
  let regalos = regalosDelPedido(o);
  for (;;) {
    const reserva = await reservarInventario(unidadesDe({ lines: o.lines, regalos }));
    if (reserva.ok || !regalos.some((r) => r.productId === reserva.productId)) return { reserva, regalos };
    regalos = regalos.filter((r) => r.productId !== reserva.productId);
  }
}

/** Unidades que ocupa un pedido en el inventario, con los regalos incluidos. */
const unidadesDe = (o: Pick<Order, 'lines' | 'regalos' | 'regalo'>) => [
  ...o.lines.map((l) => ({ productId: l.productId, qty: l.qty })),
  ...regalosDelPedido(o).map((r) => ({ productId: r.productId, qty: 1 })),
];

export class OrderError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'carrito_vacio'
      | 'producto_invalido'
      | 'cotizacion_invalida'
      | 'cod_sin_cobertura'
      | 'cupon_invalido'
      | 'pedido_no_encontrado'
      | 'estado_invalido'
      | 'almacenamiento_no_apto'
      | 'sin_stock'
      | 'guia_no_modificable'
      | 'recogida_invalida'
      | 'no_es_prueba'
      | 'nota_requerida'
  ) {
    super(message);
    this.name = 'OrderError';
  }
}

// ---------------------------------------------------------------- creación

/**
 * Crea el pedido y el intento de pago.
 *
 * El pedido nace `awaiting_payment` (o `paid` si es contra entrega, donde el
 * dinero lo asegura el recaudo). El inventario no se reserva porque el
 * catálogo actual no lo lleva; el día que lo lleve, la reserva con TTL va
 * exactamente aquí, antes de persistir.
 */
export async function crearPedido(
  input: CreateOrderInput,
  context: PaymentContext = {}
): Promise<{ order: Order; intent: PaymentIntent }> {
  if (!input.lines?.length) {
    throw new OrderError('El carrito está vacío.', 'carrito_vacio');
  }

  // Antes que nada: ¿vamos a poder recordar este pedido?
  //
  // Crear un pedido, mostrarle al cliente a qué llave transferir y después no
  // encontrarlo es peor que no venderle: cobra y pierde la orden. Si el
  // almacenamiento no es apto, se corta aquí y el checkout muestra el motivo.
  const disco = almacenamiento();
  if (!disco.apto) {
    console.error(`[orchestrator] creación de pedidos bloqueada — ${disco.motivo}`);
    throw new OrderError(
      'No podemos recibir pedidos en este momento. Escríbenos por WhatsApp y te ayudamos a completar tu compra.',
      'almacenamiento_no_apto'
    );
  }

  // --- líneas y subtotal, siempre con el precio del catálogo del servidor
  const campanas = await campanasVigentes();
  const categoriaDe = new Map<string, string>();
  const lines: OrderLine[] = [];
  for (const linea of input.lines) {
    const producto = await getProductById(linea.productId);
    if (!producto) {
      throw new OrderError(`El producto ${linea.productId} ya no está disponible.`, 'producto_invalido');
    }

    const qty = Math.max(1, Math.min(99, Math.floor(linea.qty)));
    const precio = precioProducto(producto, qty, campanas);
    categoriaDe.set(producto.id, producto.category);

    lines.push({
      productId: producto.id,
      name: producto.name,
      color: linea.color || producto.colors[0]?.name || '',
      size: linea.size || producto.sizes[0] || '',
      qty,
      unitPrice: precio.unit,
      ...(precio.pct > 0 ? { listPrice: precio.list, promo: precio.etiqueta } : {}),
      weightGrams: logisticaDe(producto.id, producto).weightGrams,
      lengthCm: logisticaDe(producto.id, producto).lengthCm,
      widthCm: logisticaDe(producto.id, producto).widthCm,
      heightCm: logisticaDe(producto.id, producto).heightCm,
    });
  }

  const subtotal = lines.reduce((suma, l) => suma + l.unitPrice * l.qty, 0);

  // --- cupón: lo valida y lo calcula el servidor; el navegador solo manda el código
  let couponDiscount = 0;
  let cuponAplicado: { id: string; code: string; pct: number } | undefined;
  let usoCuponReservado = false;
  let inventarioReservado = false;
  if (input.couponCode?.trim()) {
    const config = await getPromoConfig();
    const resultado = aplicarCupon(
      input.couponCode,
      lines.map((l) => ({ id: l.productId, category: categoriaDe.get(l.productId) ?? '', unit: l.unitPrice, qty: l.qty, enPromocion: l.listPrice != null })),
      config.coupons
    );
    if (!resultado.ok) throw new OrderError(resultado.motivo, 'cupon_invalido');
    // Los cupones son solo para la primera compra: cuenta quien ya pagó (o avisó su transferencia) con este correo.
    // Un pedido sin pagar no cuenta: si no, quien se devuelve de la pasarela pierde el cupón al reintentar.
    const correoCliente = input.customer.email.trim().toLowerCase();
    const previos = await orders.list({ limite: 500 });
    const yaCompro = (o: Order) => ['approved', 'in_review', 'refunded'].includes(o.payment.status);
    const compras = previos.filter((o) => !o.esPrueba && o.customer.email.trim().toLowerCase() === correoCliente && yaCompro(o));
    if (resultado.coupon.kind === 'recompra') {
      const desde = new Date(Date.now() - 120 * 86400_000).toISOString();
      if (!compras.some((o) => o.createdAt >= desde)) {
        throw new OrderError('Este cupón es para quienes ya compraron en la tienda (usa el mismo correo). Quítalo para continuar.', 'cupon_invalido');
      }
      if (compras.some((o) => o.coupon?.id === resultado.coupon.id)) {
        throw new OrderError('Ya usaste este cupón. Quítalo para continuar.', 'cupon_invalido');
      }
    } else if (compras.length > 0) {
      throw new OrderError('Los cupones son solo para la primera compra. Quita el cupón para continuar.', 'cupon_invalido');
    }
    couponDiscount = resultado.descuento;
    cuponAplicado = { id: resultado.coupon.id, code: resultado.coupon.code, pct: resultado.coupon.pct };
  }

  // --- envío: se re-cotiza en el servidor y se busca la opción elegida
  const destination = {
    departamento: input.address.departamento,
    ciudad: input.address.ciudad,
    direccion: input.address.direccion,
    barrio: input.address.barrio,
    codigoPostal: input.address.codigoPostal,
  };

  const esContraEntrega = input.method === 'COD';
  const parcel = armarPaquete(lines, subtotal);
  const quote = await resolverCotizacion(input.quoteId, destination, parcel, subtotal, esContraEntrega);

  if (!quote) {
    throw new OrderError(
      esContraEntrega
        ? 'Esa transportadora no ofrece contra entrega para tu destino. Elige otra opción de envío o paga en línea.'
        : 'La opción de envío ya no está disponible. Vuelve a cotizar.',
      esContraEntrega ? 'cod_sin_cobertura' : 'cotizacion_invalida'
    );
  }

  // --- contra entrega: la cobertura se valida ANTES de aceptar el pedido
  let codFee = 0;
  if (esContraEntrega) {
    // El recaudo lo hace la transportadora: no aplica a recoger en tienda ni a la entrega el mismo día.
    if (quote.provider === 'pickup' || quote.provider === 'local') {
      throw new OrderError('El pago contra entrega solo está disponible con envío por transportadora.', 'cod_sin_cobertura');
    }
    if (!quote.cashOnDeliveryAvailable) {
      throw new OrderError('Esa transportadora no ofrece contra entrega para tu destino. Elige otra opción de envío o paga en línea.', 'cod_sin_cobertura');
    }
    const cobertura = await shippingProvider().codCoverage(destination, subtotal - couponDiscount + quote.cost);
    if (!cobertura.available) {
      throw new OrderError(
        cobertura.reason ?? `No hay contra entrega para ${input.address.ciudad}.`,
        'cod_sin_cobertura'
      );
    }
    // Lo que se le mostró al cliente en la opción de envío (comisión real de la transportadora) o, si el proveedor no la
    // informa por opción, el cargo de la cobertura: nunca menos de lo que el cliente vio.
    codFee = Math.max(quote.cashOnDeliveryFee ?? 0, cobertura.fee);
  }

  const total = subtotal - couponDiscount + quote.cost + codFee;
  const ahora = new Date();
  const reference = nuevaReferenciaPedido();
  const orderNumber = await orders.siguienteNumero();

  const order: Order = {
    id: nuevoOrderId(),
    reference,
    orderNumber,
    createdAt: ahora.toISOString(),
    updatedAt: ahora.toISOString(),
    expiresAt: new Date(ahora.getTime() + env.payments.intentTtlMinutes * 60_000).toISOString(),
    status: 'awaiting_payment',
    customer: input.customer,
    address: input.address,
    lines,
    subtotal,
    shippingCost: quote.cost + codFee,
    discount: quote.listCost - quote.cost,
    ...(cuponAplicado ? { couponDiscount, coupon: cuponAplicado } : {}),
    total,
    selectedQuote: {
      id: quote.id,
      provider: quote.provider,
      carrier: quote.carrier,
      service: quote.service,
      cost: quote.cost,
      etaLabel: quote.etaLabel,
    },
    payment: {
      provider: esContraEntrega ? 'cod' : paymentProviderFor(input.method).id,
      method: input.method,
      status: 'pending',
      reference: nuevaReferenciaPago(reference),
      amount: total,
    },
    tracking: [],
    timeline: [],
    processedEventIds: [],
  };

  registrar(order, {
    type: 'pedido_creado',
    actor: 'cliente',
    message: `Pedido creado por ${total.toLocaleString('es-CO')} COP · ${quote.carrier} ${quote.service}${cuponAplicado ? ` · cupón ${cuponAplicado.code} (−${couponDiscount.toLocaleString('es-CO')})` : ''}.`,
    meta: { metodo: input.method, envio: quote.id },
  });

  // --- reserva atómica del uso del cupón: dos compras a la vez no se llevan el último uso disponible las dos
  if (cuponAplicado) {
    const cupon = (await getPromoConfig()).coupons.find((c) => c.id === cuponAplicado!.id);
    if (!(await reservarUsoCupon(cuponAplicado.id, cupon?.usageLimit, cupon?.used ?? 0))) {
      throw new OrderError('Este cupón ya alcanzó su límite de usos.', 'cupon_invalido');
    }
    usoCuponReservado = true;
  }

  // --- reserva atómica de inventario (solo productos con control). Se devuelve si el pedido no llega a crearse,
  // y también si expira sin pagarse.
  order.regalos = [];
  for (const r of regalosDe(subtotal)) {
    if ((await obtenerStock(r.productId)) !== 0) order.regalos.push({ productId: r.productId, name: r.nombre });
  }
  const apartado = await apartarConRegalos(order);
  const reserva = apartado.reserva;
  order.regalos = apartado.regalos;
  if (order.regalos.length > 0) {
    registrar(order, { type: 'regalo', actor: 'sistema', message: `Lleva de regalo: ${order.regalos.map((r) => r.name).join(' y ')}. Empacar con el pedido.` });
  }
  if (!reserva.ok) {
    const falta = reserva;
    if (usoCuponReservado && cuponAplicado) await liberarUsoCupon(cuponAplicado.id);
    const nombre = lines.find((l) => l.productId === falta.productId)?.name ?? 'ese producto';
    throw new OrderError(
      falta.disponible > 0
        ? `Solo quedan ${falta.disponible} unidad(es) de ${nombre}. Ajusta la cantidad e intenta de nuevo.`
        : `${nombre} se agotó. Escríbenos por WhatsApp y te avisamos cuando haya de nuevo.`,
      'sin_stock'
    );
  }
  inventarioReservado = true;

  // --- intento de pago
  let intent: PaymentIntent;
  try {

  if (esContraEntrega) {
    // No pasa por pasarela: el dinero lo asegura el recaudo de la
    // transportadora, así que la guía puede crearse de una vez.
    order.payment.status = 'approved';
    order.payment.approvedAt = ahora.toISOString();
    intent = {
      id: order.payment.reference,
      provider: 'cod',
      method: 'COD',
      reference: order.payment.reference,
      amount: total,
      status: 'approved',
      expiresAt: order.expiresAt,
      instructions: {
        kind: 'cod',
        amount: total,
        note: `Paga ${total.toLocaleString('es-CO')} COP en efectivo al recibir el pedido.${env.shipping.codAutoGuide ? '' : ' Te escribiremos por WhatsApp para confirmarlo antes de despacharlo.'}`,
      },
    };
    registrar(order, {
      type: 'contra_entrega',
      actor: 'sistema',
      message: env.shipping.codAutoGuide
        ? 'Contra entrega con cobertura confirmada: el recaudo asegura el pago.'
        : 'Contra entrega: confirmar el pedido con el cliente por WhatsApp y luego generar la guía desde el panel.',
    });
  } else {
    intent = await paymentProviderFor(input.method).createIntent(order, input.method, context);
    order.payment.intentId = intent.id;
    order.payment.status = intent.status;
  }

  order.status = derivarEstado(order.payment, order.shipment);
  await orders.create(order);
  } catch (error) {
    // El pedido no llegó a existir: se devuelve el uso reservado del cupón
    if (usoCuponReservado && cuponAplicado) await liberarUsoCupon(cuponAplicado.id);
    if (inventarioReservado) await liberarInventario(unidadesDe(order));
    throw error;
  }

  // Contra entrega: por defecto NO se despacha solo. Con plantas vivas, un pedido falso o equivocado cuesta una guía y un
  // viaje de ida y vuelta, así que el vivero confirma por WhatsApp y genera la guía desde el panel (SHIPPING_COD_AUTO_GUIDE).
  if (esContraEntrega && env.shipping.codAutoGuide) {
    await crearGuia(order.id, total);
  }

  const guardado = (await orders.byId(order.id)) ?? order;
  enviarSinFallar(correoPedidoRecibido(guardado), 'pedido recibido');
  return { order: guardado, intent };
}

// ------------------------------------------------------------------- guía

/**
 * Crea la guía. **Idempotente**: si el pedido ya tiene una, no crea otra.
 *
 * Cada guía cuesta dinero, y un webhook repetido es lo normal, no la
 * excepción. Esta condición es lo único que separa un reintento inocente de
 * una factura duplicada con la transportadora.
 */
export async function crearGuia(orderId: string, cashOnDelivery?: number): Promise<Order | null> {
  // Candado por pedido: el webhook de la pasarela y el regreso del cliente llegan casi a la vez y ambos llegan
  // aquí. El cerrojo de escritura solo protege el guardado; la COMPRA de la guía (que cuesta dinero) va antes.
  const liberar = await tomarCandado(`guia:${orderId}`, 120);
  if (!liberar) {
    console.warn(`[orchestrator] ya se está generando la guía de ${orderId}; esta llamada no hace nada.`);
    return orders.byId(orderId);
  }
  try {
    return await crearGuiaConCandado(orderId, cashOnDelivery);
  } finally {
    await liberar();
  }
}

async function crearGuiaConCandado(orderId: string, cashOnDelivery?: number): Promise<Order | null> {
  const pedido = await orders.byId(orderId);
  if (!pedido) return null;

  if (pedido.shipment) return pedido;

  if (pedido.payment.status !== 'approved') {
    // Salvaguarda: aunque ninguna ruta llegue aquí sin pago, la invariante se
    // defiende en el punto donde importa.
    console.error(`[orchestrator] intento de crear guía para ${pedido.reference} sin pago aprobado.`);
    return pedido;
  }

  // Recoger en tienda no tiene transportadora que llamar: no hay destino que
  // cotizar ni guía real que generar. Queda "listo" a la espera de que el
  // cliente pase por él; `marcarRecogido()` cierra el ciclo cuando eso pasa.
  if (pedido.selectedQuote.provider === 'pickup') {
    return orders.update(orderId, (order) => {
      if (order.shipment) return order;

      order.shipment = {
        provider: 'pickup',
        status: 'created',
        carrier: 'Recoger en tienda',
        service: order.selectedQuote.service,
        cost: 0,
        trackingNumber: order.reference,
        createdAt: new Date().toISOString(),
      };
      order.tracking.push({
        status: 'created',
        description: 'Listo para recoger en tienda.',
        occurredAt: new Date().toISOString(),
      });
      order.status = derivarEstado(order.payment, order.shipment);

      registrar(order, {
        type: 'listo_para_recoger',
        actor: 'sistema',
        message: 'Pedido listo para recoger en tienda.',
      });

      return order;
    });
  }

  // Entrega el mismo día: mensajería local coordinada por el vivero, sin guía de transportadora.
  if (pedido.selectedQuote.provider === 'local') {
    return orders.update(orderId, (order) => {
      if (order.shipment) return order;

      order.shipment = {
        provider: 'local',
        status: 'created',
        carrier: order.selectedQuote.carrier,
        service: order.selectedQuote.service,
        cost: order.selectedQuote.cost,
        trackingNumber: order.reference,
        createdAt: new Date().toISOString(),
      };
      order.tracking.push({
        status: 'created',
        description: 'Entrega el mismo día: el vivero coordina el domicilio contigo por WhatsApp.',
        occurredAt: new Date().toISOString(),
      });
      order.status = derivarEstado(order.payment, order.shipment);

      registrar(order, {
        type: 'guia_creada',
        actor: 'sistema',
        message: 'Entrega el mismo día: coordinar el domicilio con el cliente por WhatsApp.',
      });

      return order;
    });
  }

  // Pedidos hechos antes de retirar una transportadora: el pago vale, pero la guía la decide una persona.
  if (esTransportadoraRetirada(pedido.selectedQuote.carrier)) {
    return orders.update(orderId, (order) => {
      if (order.shipment) return order;
      const aviso = `${AVISO_RETIRADA} ${order.selectedQuote.carrier}, que ya no se usa. No se compró guía: envíalo con otra y usa «Cerrar a mano» o «Registrar guía hecha en Envía».`;
      if (order.alerta === aviso) return order;
      order.alerta = aviso;
      registrar(order, { type: 'transportadora_retirada', actor: 'sistema', message: aviso });
      return order;
    });
  }

  const proveedor = shippingProvider();

  try {
    const parcel = armarPaquete(pedido.lines, pedido.subtotal);
    const quote = await resolverCotizacion(
      pedido.selectedQuote.id,
      pedido.address,
      parcel,
      pedido.subtotal,
      Boolean(cashOnDelivery)
    );

    const guia = await proveedor.createShipment({
      order: pedido,
      // Si la cotización original ya no existe, se usa la congelada en el
      // pedido: el cliente no puede pagar un precio y recibir otro servicio.
      quote: quote ?? ({
        ...pedido.selectedQuote,
        carrierCode: pedido.selectedQuote.carrier,
        serviceCode: pedido.selectedQuote.service,
        listCost: pedido.selectedQuote.cost,
        currency: 'COP',
        etaMinDays: 0,
        etaMaxDays: 0,
        cashOnDeliveryAvailable: false,
        cashOnDeliveryFee: 0,
      } as ShippingQuote),
      cashOnDelivery,
    });

    // Envia no reserva tarifa entre cotizar y generar (confirmado en su
    // propia guía de integración): el precio pudo moverse en las horas que
    // pasan entre que el cliente ve el total en el checkout y que alguien
    // aprueba el pago a mano. `actualCost` es lo que la transportadora
    // facturó de verdad al generar; se compara contra lo cotizado para que
    // una diferencia de margen quede visible en la bitácora del pedido en
    // vez de perderse — nunca se le cobra otra cosa al cliente por esto.
    if (guia.providerBalance != null) {
      console.log(`[orchestrator] saldo en ${guia.provider} tras esta guía: ${guia.providerBalance}`);
    }
    const cotizado = guia.cost + (quote ? quote.listCost - quote.cost : pedido.discount ?? 0); // precio completo: lo que pagó el cliente más lo que puso el vivero
    const diferenciaCosto =
      guia.actualCost != null ? Math.round(guia.actualCost - cotizado) : 0;

    const conGuia = await orders.update(orderId, (order) => {
      // Segunda verificación dentro de la escritura serializada: dos webhooks
      // simultáneos podrían haber pasado juntos la comprobación de arriba.
      if (order.shipment) return order;

      order.shipment = {
        provider: guia.provider,
        status: guia.status,
        carrier: guia.carrier,
        service: guia.service,
        cost: guia.cost,
        trackingNumber: guia.trackingNumber,
        labelUrl: guia.labelUrl,
        codAmount: guia.codAmount,
        createdAt: new Date().toISOString(),
        externalId: guia.externalId,
        actualCost: guia.actualCost,
      };
      order.tracking.push({
        status: 'created',
        description: `Guía generada con ${guia.carrier}.`,
        occurredAt: new Date().toISOString(),
      });
      order.status = derivarEstado(order.payment, order.shipment);

      registrar(order, {
        type: 'guia_creada',
        actor: 'sistema',
        message: `Guía ${guia.trackingNumber} · ${guia.carrier} ${guia.service}.`,
        meta: { trackingNumber: guia.trackingNumber },
      });

      // Umbral de $100 COP: filtra el redondeo de centavos, no una
      // diferencia real. Se registra tanto si cobraron de más (se pierde
      // margen) como de menos (barato, pero vale la pena saber por qué).
      if (Math.abs(diferenciaCosto) > 100) {
        registrar(order, {
          type: 'costo_envio_distinto',
          actor: 'sistema',
          message:
            diferenciaCosto > 0
              ? `La transportadora cobró ${diferenciaCosto} COP más de lo cotizado ($${cotizado} → $${guia.actualCost}).`
              : `La transportadora cobró ${Math.abs(diferenciaCosto)} COP menos de lo cotizado ($${cotizado} → $${guia.actualCost}).`,
          meta: { cotizado, cobrado: guia.actualCost },
        });
      }

      return order;
    });
    // Aviso al cliente con su número de guía (solo si esta llamada fue la que creó la guía).
    if (conGuia?.shipment?.trackingNumber === guia.trackingNumber && conGuia.shipment.provider !== 'pickup' && conGuia.shipment.provider !== 'local') {
      enviarSinFallar(correoEnvio(conGuia), 'guía generada');
      if (conGuia.payment.method === 'COD') enviarSinFallar(enviarCompraMeta(conGuia.id), 'compra a Meta');
    }
    return conGuia;
  } catch (error) {
    // El pago ya está confirmado: que falle la transportadora no puede tumbar
    // el pedido. Queda pagado y sin guía, visible en el panel para reintentar.
    console.error(`[orchestrator] no se pudo crear la guía de ${pedido.reference}:`, error);

    return orders.update(orderId, (order) => {
      registrar(order, {
        type: 'guia_fallida',
        actor: 'sistema',
        message: `No se pudo generar la guía: ${(error as Error).message}. Reintentar desde el panel.`,
      });
      return order;
    });
  }
}

// ------------------------------------------------------------------ pagos

/**
 * El cliente avisa que ya transfirió. **No confirma nada.**
 *
 * Deja el pedido en `in_review` para que aparezca en la bandeja del panel. Lo
 * único que aprueba un pago es ver el dinero en la cuenta.
 */
export async function declararPago(reference: string, nota?: string): Promise<Order | null> {
  const pedido = await orders.byReference(reference);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');

  if (pedido.payment.status !== 'pending') return pedido;

  return orders.update(pedido.id, (order) => {
    order.payment.status = 'in_review';
    order.payment.declaredAt = new Date().toISOString();
    if (nota) order.payment.notes = nota.slice(0, 500);
    order.status = derivarEstado(order.payment, order.shipment);

    registrar(order, {
      type: 'pago_declarado',
      actor: 'cliente',
      message: 'El cliente reporta haber hecho la transferencia. Pendiente de verificar el abono.',
    });
    return order;
  });
}

/**
 * Aprueba el pago y dispara la guía. Es el punto donde el dinero pasa a estar
 * asegurado, sea porque un humano lo vio en el extracto o porque la pasarela
 * lo confirmó por webhook.
 */
export async function aprobarPago(
  orderId: string,
  actor: 'admin' | 'webhook',
  quien?: string
): Promise<Order | null> {
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');

  if (pedido.payment.status === 'approved') {
    // Ya estaba aprobado: puede que falte la guía si la transportadora falló
    // en el intento anterior.
    return pedido.shipment || pedido.sinExistencias ? pedido : crearGuia(orderId);
  }

  let reactivar = false;
  const aprobado = await orders.update(orderId, (order) => {
    // Se decide dentro del cerrojo: si dos avisos llegan a la vez, solo uno vuelve a apartar las unidades.
    reactivar = Boolean(order.reservaDevuelta) && order.payment.status !== 'approved';
    if (reactivar) order.reservaDevuelta = undefined;
    order.payment.status = 'approved';
    order.payment.approvedAt = new Date().toISOString();
    if (quien) order.payment.verifiedBy = quien;
    order.status = derivarEstado(order.payment, order.shipment);

    registrar(order, {
      type: 'pago_aprobado',
      actor,
      message:
        actor === 'admin'
          ? `Abono verificado en cuenta${quien ? ` por ${quien}` : ''}.`
          : 'Pago confirmado por la pasarela.',
    });
    return order;
  });

  // Comprobante de pago al correo (solo la primera vez: arriba se sale si ya estaba aprobado)
  if (aprobado && pedido.payment.method !== 'COD') enviarSinFallar(correoComprobante(aprobado), 'comprobante de pago');
  // Meta: la compra también se cuenta desde el servidor (API de conversiones). El contra entrega se cuenta al generar la guía.
  if (aprobado && pedido.payment.method !== 'COD') enviarSinFallar(enviarCompraMeta(aprobado.id), 'compra a Meta');

  if (aprobado && reactivar && !(await volverAApartar(aprobado))) return orders.byId(orderId);

  return crearGuia(orderId, pedido.payment.method === 'COD' ? pedido.total : undefined);
}

export async function rechazarPago(
  orderId: string,
  actor: 'admin' | 'webhook',
  motivo: string
): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    // Un rechazo que llega después de vencido no cambia nada.
    if (order.payment.status === 'approved' || order.payment.status === 'expired') return order;

    order.payment.status = 'declined';
    order.payment.notes = motivo.slice(0, 500);
    order.status = derivarEstado(order.payment, order.shipment);

    registrar(order, { type: 'pago_rechazado', actor, message: motivo });
    return order;
  });
}

/**
 * Un pedido vencido que sí se pagó recupera sus unidades y su cupón. Si ya no quedan unidades, queda marcado en rojo
 * y sin guía automática: devuelve false.
 */
async function volverAApartar(pedido: Order): Promise<boolean> {
  if (pedido.coupon) await reservarUsoCupon(pedido.coupon.id, undefined);
  const { reserva, regalos } = await apartarConRegalos(pedido);
  const nombre = reserva.ok ? '' : pedido.lines.find((l) => l.productId === reserva.productId)?.name ?? 'un producto';
  await orders.update(pedido.id, (order) => {
    if (reserva.ok) {
      order.regalos = regalos;
      registrar(order, { type: 'pago_tardio', actor: 'sistema', message: 'Se pagó después de vencer: se volvieron a apartar las unidades.' });
    } else {
      order.sinExistencias = true;
      order.alerta = `Pagó después de vencer y ya no hay unidades de ${nombre}. No se generó guía: reponer o devolver el dinero.`;
      registrar(order, { type: 'pago_tardio_sin_stock', actor: 'sistema', message: order.alerta });
    }
    return order;
  });
  return reserva.ok;
}

/**
 * Vuelve a poner el pedido en espera de pago, con una referencia nueva.
 *
 * Sirve cuando el cliente dijo "ya pagué" y el abono nunca apareció: en vez de
 * cancelar, se le da otra oportunidad sin ensuciar la conciliación (la
 * referencia vieja queda inutilizada).
 */
export async function reintentarPago(orderId: string): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    if (order.payment.status === 'approved') return order;

    order.payment.status = 'pending';
    order.payment.reference = nuevaReferenciaPago(order.reference);
    order.payment.declaredAt = undefined;
    order.expiresAt = new Date(Date.now() + env.payments.intentTtlMinutes * 60_000).toISOString();
    order.status = derivarEstado(order.payment, order.shipment);

    registrar(order, {
      type: 'pago_reintentado',
      actor: 'admin',
      message: `Nueva referencia de pago: ${order.payment.reference}.`,
    });
    return order;
  });
}

/** Webhook de la pasarela ya validado por el adaptador. */
export async function onPaymentWebhook(evento: {
  eventId: string;
  reference: string;
  intentId: string;
  status: string;
  amount: number;
  voided?: boolean;
}): Promise<{ procesado: boolean; motivo?: string }> {
  const pedido = await orders.byPaymentReference(evento.reference);
  if (!pedido) return { procesado: false, motivo: 'referencia desconocida' };

  if (pedido.processedEventIds.includes(evento.eventId)) {
    return { procesado: false, motivo: 'evento ya procesado' };
  }

  // Anulación o rechazo DESPUÉS de haber aprobado: no se deshace nada solo (puede haber guía comprada), pero el
  // pedido queda marcado para que una persona lo revise y el cliente no reciba mercancía sin que se haya cobrado.
  if (pedido.payment.status === 'approved' && evento.status === 'declined') {
    await orders.update(pedido.id, (order) => {
      order.processedEventIds.push(evento.eventId);
      order.alerta = evento.voided
        ? 'Wompi ANULÓ el pago ya aprobado. Revisar si hay que cancelar el envío y reembolsar.'
        : 'Wompi reporta el pago como rechazado después de aprobarlo. Revisar en el panel de Wompi.';
      registrar(order, { type: 'pago_revertido', actor: 'webhook', message: order.alerta });
      return order;
    });
    console.error(`[orchestrator] ALERTA: pago revertido en el pedido ${pedido.reference}.`);
    return { procesado: true, motivo: 'pago revertido: marcado para revisión' };
  }

  // El monto tiene que cuadrar. Un pago parcial no despacha.
  if (evento.status === 'approved' && evento.amount !== pedido.total) {
    await orders.update(pedido.id, (order) => {
      order.processedEventIds.push(evento.eventId);
      order.alerta = `Se recibieron ${evento.amount.toLocaleString('es-CO')} COP y el pedido vale ${order.total.toLocaleString('es-CO')}.`;
      registrar(order, {
        type: 'pago_monto_no_coincide',
        actor: 'webhook',
        message: `Se recibieron ${evento.amount.toLocaleString('es-CO')} COP y el pedido vale ${order.total.toLocaleString('es-CO')}. Revisar a mano.`,
      });
      return order;
    });
    return { procesado: false, motivo: 'monto no coincide' };
  }

  await orders.update(pedido.id, (order) => {
    order.payment.intentId = evento.intentId;
    return order;
  });

  // Primero se aplica el efecto y DESPUÉS se marca el evento como procesado: si aprobar falla a la mitad, la
  // pasarela reintenta y el evento no se descarta como "ya procesado" (aprobarPago es idempotente).
  if (evento.status === 'approved') {
    await aprobarPago(pedido.id, 'webhook');
  } else if (evento.status === 'declined') {
    await rechazarPago(pedido.id, 'webhook', 'La pasarela rechazó el pago.');
  }

  await orders.update(pedido.id, (order) => {
    if (!order.processedEventIds.includes(evento.eventId)) order.processedEventIds.push(evento.eventId);
    return order;
  });

  return { procesado: true };
}

// ------------------------------------------------------------------ envío

/** Webhook de la transportadora ya validado por el adaptador. */
export async function onShippingWebhook(evento: {
  eventId: string;
  trackingNumber: string;
  status: ShipmentStatus;
  description: string;
  occurredAt: string;
  location?: string;
}): Promise<{ procesado: boolean; motivo?: string }> {
  const pedido = await orders.byTrackingNumber(evento.trackingNumber);
  if (!pedido) return { procesado: false, motivo: 'guía desconocida' };

  if (pedido.processedEventIds.includes(evento.eventId)) {
    return { procesado: false, motivo: 'evento ya procesado' };
  }

  await orders.update(pedido.id, (order) => {
    order.processedEventIds.push(evento.eventId);
    if (!order.shipment) return order;

    order.shipment.status = evento.status;
    order.tracking.push({
      status: evento.status,
      description: evento.description,
      occurredAt: evento.occurredAt,
      location: evento.location,
    });
    order.status = derivarEstado(order.payment, order.shipment);

    // Una entrega fallida en contra entrega es producto en la calle y dinero
    // que no existe: se marca para que salte en el panel antes que el resto.
    const critico = evento.status === 'incident' && order.payment.method === 'COD';

    registrar(order, {
      type: critico ? 'novedad_contra_entrega' : 'envio_actualizado',
      actor: 'webhook',
      message: critico
        ? `PRIORIDAD: novedad en un contra entrega — ${evento.description}`
        : evento.description,
    });
    return order;
  });

  return { procesado: true };
}

/**
 * Seguimiento por consulta directa: se pregunta a la transportadora por los envíos que siguen abiertos. El estado que
 * ella informa AHORA es la verdad (puede incluso devolver a «por recoger» uno mal marcado) y así el panel y el cliente
 * ven avanzar el pedido aunque el webhook no esté configurado.
 *
 * Es barato a propósito: máximo 20 guías por vez, las consultadas hace más tiempo primero, y solo envíos de una
 * transportadora real que no estén entregados ni devueltos.
 */
const CADA_MS = 5 * 60_000;

/** Consulta una guía y aplica lo que cambió. Devuelve `true` si el pedido quedó distinto. */
export async function actualizarSeguimiento(pedido: Order): Promise<boolean> {
  const proveedor = shippingProvider();
  if (!esGuiaDeTransportadora(pedido) || pedido.shipment!.manual) return false; // movido a mano: no se pisa
  const guia = pedido.shipment!.trackingNumber;

  const consulta = proveedor.consultar
    ? await proveedor.consultar(guia)
    : await proveedor.track(guia).then((eventos) => ({ eventos, anulada: false, estado: [...eventos].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).pop()?.status }));

  let cambio = false;
  await orders.update(pedido.id, (order) => {
    // Mientras se consultaba pudo cambiarse la guía.
    if (!order.shipment || order.shipment.trackingNumber !== guia) return order;
    order.shipment.consultadaAt = new Date().toISOString();

    const conocidos = new Set(order.tracking.map((t) => `${t.occurredAt}|${t.description}`));
    // La respuesta sin historial trae un evento sintético: solo vale si el pedido no tiene nada propio.
    const nuevos = consulta.eventos
      .filter((e) => !conocidos.has(`${e.occurredAt}|${e.description}`))
      .filter((e) => !(order.tracking.length && /^(created|pending|canceled|cancelled)$/i.test(e.description)))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    for (const e of nuevos) {
      order.tracking.push(e);
      registrar(order, { type: 'envio_actualizado', actor: 'sistema', message: `Transportadora: ${e.description}` });
      cambio = true;
    }

    if (consulta.anulada) {
      if (!order.shipment.anulada) {
        order.shipment.anulada = true;
        order.alerta = `La guía ${guia} (${order.shipment.carrier}) aparece CANCELADA en la transportadora. Registra la guía nueva con «Cambiar guía» para que el cliente pueda rastrear su pedido.`;
        registrar(order, { type: 'guia_cancelada_proveedor', actor: 'sistema', message: `La guía ${guia} aparece cancelada en la transportadora.` });
        cambio = true;
      }
      return order;
    }

    if (consulta.estado && consulta.estado !== order.shipment.status) {
      order.shipment.status = consulta.estado;
      order.status = derivarEstado(order.payment, order.shipment);
      const critico = consulta.estado === 'incident' && order.payment.method === 'COD';
      registrar(order, {
        type: critico ? 'novedad_contra_entrega' : 'envio_actualizado',
        actor: 'sistema',
        message: `${critico ? 'PRIORIDAD: novedad en un contra entrega. ' : ''}Estado del envío: ${etiquetaEnvio(consulta.estado)}.`,
      });
      cambio = true;
    }
    return order;
  });
  return cambio;
}

export async function sincronizarSeguimientos(max = 20, edadMinimaMs = CADA_MS): Promise<{ revisados: number; actualizados: number }> {
  if (shippingProvider().id === 'tarifa-propia') return { revisados: 0, actualizados: 0 };

  const ahora = Date.now();
  const edad = (o: Order) => ahora - new Date(o.shipment!.consultadaAt ?? 0).getTime();
  const todos = await orders.list({ limite: 500 });
  const enCurso = todos
    .filter((o) => esGuiaDeTransportadora(o) && !o.shipment!.manual && !o.shipment!.anulada && !['delivered', 'returned'].includes(o.shipment!.status))
    .filter((o) => edad(o) >= edadMinimaMs)
    .sort((a, b) => edad(b) - edad(a))
    .slice(0, max);

  let actualizados = 0;
  for (const pedido of enCurso) {
    try {
      if (await actualizarSeguimiento(pedido)) actualizados++;
    } catch (error) {
      console.warn(`[seguimiento] no se pudo consultar la guía ${pedido.shipment!.trackingNumber}:`, error instanceof Error ? error.message.slice(0, 160) : error);
    }
  }
  return { revisados: enCurso.length, actualizados };
}

/**
 * Registra en el pedido una guía hecha por fuera (en la página del proveedor). La anterior queda en el historial, el
 * cliente recibe el número nuevo por correo y el seguimiento continúa con él. No compra ni anula nada.
 */
export async function cambiarGuia(
  orderId: string,
  quien: string,
  nueva: { trackingNumber: string; carrierCode: string; carrier: string; recogida?: string; avisarCliente: boolean }
): Promise<Order | null> {
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
  if (pedido.payment.status !== 'approved') throw new OrderError('El pedido no tiene el pago aprobado.', 'guia_no_modificable');
  if (pedido.selectedQuote.provider === 'pickup' || pedido.selectedQuote.provider === 'local') {
    throw new OrderError('Este pedido no se envía con transportadora.', 'guia_no_modificable');
  }
  if (pedido.shipment?.status === 'delivered') throw new OrderError('El pedido ya figura como entregado.', 'guia_no_modificable');
  if (pedido.shipment?.trackingNumber === nueva.trackingNumber) throw new OrderError('Esa guía ya es la del pedido.', 'guia_no_modificable');
  const otro = await orders.byTrackingNumber(nueva.trackingNumber);
  if (otro && otro.id !== orderId && otro.shipment?.trackingNumber === nueva.trackingNumber) {
    throw new OrderError(`Esa guía ya está en el pedido ${otro.reference}.`, 'guia_no_modificable');
  }

  const ahora = new Date().toISOString();
  const actualizado = await orders.update(orderId, (order) => {
    const anterior = order.shipment;
    if (anterior) {
      order.guiasAnuladas = [...(order.guiasAnuladas ?? []), { trackingNumber: anterior.trackingNumber, carrier: anterior.carrier, cancelledAt: ahora, cancelledBy: quien }];
    }
    order.shipment = {
      provider: shippingProvider().id,
      status: 'created',
      carrier: nueva.carrier,
      carrierCode: nueva.carrierCode,
      service: anterior?.service ?? order.selectedQuote.service,
      cost: anterior?.cost ?? order.selectedQuote.cost,
      trackingNumber: nueva.trackingNumber,
      codAmount: anterior?.codAmount,
      createdAt: ahora,
      ...(nueva.recogida ? { pickup: { number: nueva.recogida, date: '', timeFrom: '', timeTo: '', requestedAt: ahora, requestedBy: quien } } : {}),
    };
    order.tracking = [{ status: 'created', description: `Guía generada con ${nueva.carrier}.`, occurredAt: ahora }];
    order.status = derivarEstado(order.payment, order.shipment);
    if (order.alerta && ((anterior && order.alerta.includes(anterior.trackingNumber)) || order.alerta.startsWith(AVISO_RETIRADA))) order.alerta = undefined;
    registrar(order, {
      type: 'guia_cambiada',
      actor: 'admin',
      message: `${quien} cambió la guía ${anterior ? `${anterior.trackingNumber} por ` : ''}${nueva.trackingNumber} (${nueva.carrier}).${nueva.recogida ? ` Recogida ${nueva.recogida}.` : ''}`,
    });
    return order;
  });
  if (actualizado && nueva.avisarCliente) enviarSinFallar(correoEnvio(actualizado), 'guía cambiada');
  return actualizado;
}

/**
 * Marca como girado el recaudo de un contra entrega.
 *
 * El agregador gira entre 4 y 11 días hábiles después de entregar, así que la
 * conciliación es un cruce aparte: entregados contra girados.
 */
export async function conciliarRecaudo(orderId: string, quien: string): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    if (!order.shipment) return order;
    order.shipment.codSettledAt = new Date().toISOString();
    registrar(order, {
      type: 'recaudo_conciliado',
      actor: 'admin',
      message: `Giro del recaudo recibido y conciliado por ${quien}.`,
    });
    return order;
  });
}

/**
 * Cierra el ciclo de un pedido de recoger en tienda: el cliente ya pasó por
 * él. No aplica a envíos con transportadora — esos se entregan solos vía el
 * webhook de tracking.
 */
export async function marcarRecogido(orderId: string, quien: string): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    if (!order.shipment || order.shipment.provider !== 'pickup') return order;
    if (order.shipment.status === 'delivered') return order;

    order.shipment.status = 'delivered';
    order.tracking.push({
      status: 'delivered',
      description: 'Recogido en tienda.',
      occurredAt: new Date().toISOString(),
    });
    order.status = derivarEstado(order.payment, order.shipment);

    registrar(order, {
      type: 'recogido',
      actor: 'admin',
      message: `${quien} marcó el pedido como recogido en tienda.`,
    });

    return order;
  });
}

// ------------------------------------------------- anular guía y agendar recogida

/** Código de la transportadora en el proveedor, sacado del id de la cotización congelada en el pedido (`envia:<carrier>:<servicio>`). */
function codigoTransportadora(pedido: Order): string {
  if (pedido.shipment?.carrierCode) return pedido.shipment.carrierCode;
  const partes = pedido.selectedQuote.id.split(':');
  return partes.length >= 3 ? partes[1] : pedido.selectedQuote.carrier;
}

/** ¿La guía es de una transportadora real (no recoger en tienda ni entrega el mismo día)? */
const esGuiaDeTransportadora = (p: Order) => Boolean(p.shipment) && p.shipment!.provider !== 'pickup' && p.shipment!.provider !== 'local' && p.shipment!.provider !== 'manual';

/**
 * Anula la guía de un pedido que aún no fue recogido por la transportadora. Deja el rastro en `guiasAnuladas` y en la
 * bitácora, y el pedido vuelve a "pagado sin guía" para poder generar otra (p. ej. tras corregir la dirección).
 * Si la transportadora no permite anular por API (Inter Rapidísimo), lanza CancelNotSupportedError con las instrucciones.
 */
export async function anularGuia(orderId: string, quien: string): Promise<Order | null> {
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
  if (!esGuiaDeTransportadora(pedido)) throw new OrderError('Este pedido no tiene una guía de transportadora que anular.', 'guia_no_modificable');
  const guia = pedido.shipment!;
  if (guia.anulada) throw new OrderError('Esa guía ya está cancelada: usa «Cambiar guía».', 'guia_no_modificable');
  if (guia.status !== 'created') {
    throw new OrderError('La transportadora ya recogió o movió el paquete: la guía no se puede anular desde aquí.', 'guia_no_modificable');
  }

  const proveedor = shippingProvider();
  if (!proveedor.cancelShipment) throw new OrderError('El proveedor de envíos activo no permite anular guías.', 'guia_no_modificable');

  const resultado = await proveedor.cancelShipment({ trackingNumber: guia.trackingNumber, carrierCode: codigoTransportadora(pedido) });

  return orders.update(orderId, (order) => {
    if (!order.shipment || order.shipment.trackingNumber !== guia.trackingNumber) return order;
    order.guiasAnuladas = [
      ...(order.guiasAnuladas ?? []),
      { trackingNumber: guia.trackingNumber, carrier: guia.carrier, cancelledAt: new Date().toISOString(), cancelledBy: quien, balanceReturned: resultado.balanceReturned },
    ];
    order.shipment = undefined;
    order.tracking = [];
    order.status = derivarEstado(order.payment, order.shipment);
    registrar(order, {
      type: 'guia_anulada',
      actor: 'admin',
      message: `${quien} anuló la guía ${guia.trackingNumber} (${guia.carrier}). ${resultado.message ?? ''}`.trim(),
    });
    return order;
  });
}

/**
 * Agenda UNA recogida a domicilio por transportadora para todos los paquetes con guía que aún no tienen recogida: cada
 * solicitud tiene tarifa, así que se agrupan los pedidos de la misma transportadora en lugar de pedir una por pedido.
 * Devuelve el pedido pedido y cuántos paquetes entraron.
 */
export async function agendarRecogida(
  orderId: string,
  quien: string,
  ventana: { fecha: string; desde: number; hasta: number }
): Promise<{ order: Order | null; paquetes: number; numero: string }> {
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
  if (!esGuiaDeTransportadora(pedido) || pedido.shipment!.status !== 'created' || pedido.shipment!.anulada) {
    throw new OrderError('Solo se puede agendar la recogida de una guía recién generada (la transportadora aún no la tiene).', 'recogida_invalida');
  }
  if (pedido.shipment!.pickup) throw new OrderError('Este paquete ya tiene una recogida agendada.', 'recogida_invalida');

  // Fecha: hoy o dentro de los próximos 14 días, no domingo; franja entre las 7 y las 19 h.
  const hoy = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()) + 'T00:00:00');
  const dia = new Date(ventana.fecha + 'T00:00:00');
  const dias = Math.round((dia.getTime() - hoy.getTime()) / 86_400_000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ventana.fecha) || Number.isNaN(dia.getTime()) || dias < 0 || dias > 14) {
    throw new OrderError('La fecha de recogida debe ser desde hoy y dentro de los próximos 14 días.', 'recogida_invalida');
  }
  if (dia.getDay() === 0) throw new OrderError('Las transportadoras no recogen los domingos.', 'recogida_invalida');
  if (!(ventana.desde >= 7 && ventana.hasta <= 19 && ventana.hasta - ventana.desde >= 2)) {
    throw new OrderError('La franja de recogida debe estar entre las 7:00 y las 19:00 y durar al menos 2 horas.', 'recogida_invalida');
  }

  const proveedor = shippingProvider();
  if (!proveedor.schedulePickup) throw new OrderError('El proveedor de envíos activo no agenda recogidas.', 'recogida_invalida');

  const carrierCode = codigoTransportadora(pedido);
  const todos = await orders.list({ limite: 500 });
  const grupo = todos.filter(
    (o) => !o.esPrueba && esGuiaDeTransportadora(o) && !o.shipment!.anulada && o.shipment!.status === 'created' && !o.shipment!.pickup && codigoTransportadora(o) === carrierCode
  );
  if (!grupo.some((o) => o.id === pedido.id)) grupo.push(pedido);

  const pesoKg = grupo.reduce((suma, o) => {
    const p = armarPaquete(o.lines, o.subtotal);
    return suma + Math.max(1, pesoFacturableKg(p.weightGrams, p.lengthCm, p.widthCm, p.heightCm));
  }, 0);

  const recogida = await proveedor.schedulePickup({
    carrierCode,
    trackingNumbers: grupo.map((o) => o.shipment!.trackingNumber),
    date: ventana.fecha,
    timeFrom: ventana.desde,
    timeTo: ventana.hasta,
    totalWeightKg: pesoKg,
    instructions: `Plantas vivas: manipular con cuidado. ${grupo.length} paquete(s).`,
  });

  const registro = { number: recogida.pickupNumber, date: recogida.date, timeFrom: recogida.timeFrom, timeTo: recogida.timeTo, fee: recogida.fee, requestedAt: new Date().toISOString(), requestedBy: quien };
  let resultado: Order | null = null;
  for (const o of grupo) {
    const actualizado = await orders.update(o.id, (order) => {
      if (!order.shipment) return order;
      order.shipment.pickup = registro;
      registrar(order, {
        type: 'recogida_agendada',
        actor: 'admin',
        message: `${quien} agendó la recogida #${recogida.pickupNumber} con ${order.shipment.carrier} para el ${recogida.date} (${recogida.timeFrom}–${recogida.timeTo}).${recogida.fee != null ? ` Tarifa: $${Math.round(recogida.fee).toLocaleString('es-CO')}.` : ''}`,
      });
      return order;
    });
    if (o.id === pedido.id) resultado = actualizado;
  }
  return { order: resultado, paquetes: grupo.length, numero: recogida.pickupNumber };
}

// ----------------------------------------------------------- pedidos de prueba

export async function marcarPrueba(orderId: string, esPrueba: boolean, quien: string): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    if (Boolean(order.esPrueba) === esPrueba) return order;
    order.esPrueba = esPrueba || undefined;
    registrar(order, { type: 'pedido_prueba', actor: 'admin', message: `${quien} ${esPrueba ? 'marcó el pedido como prueba' : 'quitó la marca de prueba'}.` });
    return order;
  });
}

/**
 * Elimina un pedido de prueba. Exige la marca previa (dos pasos: un pedido real no se borra de un solo clic). Devuelve
 * las unidades apartadas (un pedido expirado ya las devolvió) y el uso del cupón.
 */
export async function eliminarPedido(orderId: string, quien: string): Promise<Order> {
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
  if (!pedido.esPrueba) throw new OrderError('Solo se pueden eliminar pedidos marcados como prueba.', 'no_es_prueba');
  // Si dos personas pulsan a la vez, solo quien lo borra devuelve inventario y cupón.
  if (!(await orders.remove(orderId))) throw new OrderError('Ese pedido ya se había eliminado.', 'pedido_no_encontrado');
  if (!pedido.reservaDevuelta && pedido.payment.status !== 'expired') await liberarInventario(unidadesDe(pedido));
  if (pedido.coupon && !pedido.reservaDevuelta) await liberarUsoCupon(pedido.coupon.id);
  console.info(`[pedidos] ${quien} eliminó el pedido de prueba ${pedido.reference}.`);
  return pedido;
}

// ------------------------------------------------ estado a mano y novedades

const ESTADOS_A_MANO: ShipmentStatus[] = ['created', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'incident', 'returned'];

/**
 * Mueve el envío de un pedido a mano, para cuando algo se entregó (o falló) y la automatización no lo reflejó. Deja el
 * rastro en la bitácora y en el seguimiento que ve el cliente, y pausa la consulta automática de ese envío para que no
 * deshaga lo anotado (se puede devolver con `volverAlSeguimientoAutomatico`). Sin envío (pagado y nunca despachado) crea
 * uno «a mano».
 */
export async function moverEstadoManual(orderId: string, quien: string, estado: ShipmentStatus, nota?: string): Promise<Order | null> {
  if (!ESTADOS_A_MANO.includes(estado)) throw new OrderError('Ese estado no es válido.', 'estado_invalido');
  const pedido = await orders.byId(orderId);
  if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
  if (pedido.payment.status !== 'approved') throw new OrderError('El pedido no tiene el pago aprobado.', 'guia_no_modificable');
  const detalle = (nota ?? '').trim().slice(0, 400);
  if ((estado === 'incident' || estado === 'returned') && !detalle) throw new OrderError('Cuenta qué pasó: la novedad queda anotada en el pedido.', 'nota_requerida');

  return orders.update(orderId, (order) => {
    const ahora = new Date().toISOString();
    const etiqueta = etiquetaEnvio(estado);
    if (!order.shipment) {
      order.shipment = {
        provider: 'manual', status: estado, carrier: order.selectedQuote.carrier, service: order.selectedQuote.service,
        cost: order.selectedQuote.cost, trackingNumber: order.reference, createdAt: ahora,
      };
    } else {
      order.shipment.status = estado;
      if (order.shipment.anulada) order.shipment.anulada = undefined; // lo que se anota a mano manda sobre «guía cancelada»
    }
    order.shipment.manual = { at: ahora, por: quien };
    order.tracking.push({ status: estado, description: `${etiqueta}${detalle ? `: ${detalle}` : ''}`, occurredAt: ahora });
    order.status = derivarEstado(order.payment, order.shipment);
    registrar(order, { type: 'estado_manual', actor: 'admin', message: `${quien} marcó el envío como «${etiqueta}» a mano${detalle ? `: ${detalle}` : ''}.` });
    return order;
  });
}

/**
 * Cierra a mano un pedido que el vivero despachó por fuera (otra transportadora, mensajero, venta acordada por WhatsApp).
 * Confirma el pago y registra el envío SIN comprar ninguna guía. Sirve también para pedidos vencidos o cancelados que al
 * final sí se vendieron. No aplica si ya hay una guía viva: para eso están «Cambiar guía» y «Mover paso a mano».
 */
export async function cerrarManual(
  orderId: string,
  quien: string,
  datos: { carrier: string; guia?: string; estado: 'created' | 'in_transit' | 'delivered'; nota?: string; avisarCliente: boolean }
): Promise<Order | null> {
  // El mismo candado de la guía: evita que un pago que se confirma en este instante compre una en paralelo.
  const liberar = await tomarCandado(`guia:${orderId}`, 120);
  if (!liberar) throw new OrderError('Se está generando la guía de este pedido. Espera un momento y actualiza.', 'guia_no_modificable');
  try {
    const pedido = await orders.byId(orderId);
    if (!pedido) throw new OrderError('Pedido no encontrado.', 'pedido_no_encontrado');
    if (pedido.selectedQuote.provider === 'pickup') throw new OrderError('Este pedido se recoge en tienda: aprueba el pago y márcalo como recogido.', 'guia_no_modificable');
    if (pedido.shipment && !pedido.shipment.anulada) throw new OrderError('Este pedido ya tiene envío. Usa «Cambiar guía» o «Mover paso a mano».', 'guia_no_modificable');
    if (datos.guia) {
      const otro = await orders.byTrackingNumber(datos.guia);
      if (otro && otro.id !== orderId) throw new OrderError(`Esa guía ya está en el pedido ${otro.reference}.`, 'guia_no_modificable');
    }

    let reactivar = false;
    let recienPagado = false;
    const detalle = (datos.nota ?? '').trim().slice(0, 400);
    const cerrado = await orders.update(orderId, (order) => {
      const ahora = new Date().toISOString();
      recienPagado = order.payment.status !== 'approved';
      reactivar = Boolean(order.reservaDevuelta) && recienPagado;
      if (reactivar) order.reservaDevuelta = undefined;
      if (recienPagado) {
        order.payment.status = 'approved';
        order.payment.approvedAt = ahora;
        order.payment.verifiedBy = quien;
      }
      const anterior = order.shipment;
      if (anterior) order.guiasAnuladas = [...(order.guiasAnuladas ?? []), { trackingNumber: anterior.trackingNumber, carrier: anterior.carrier, cancelledAt: ahora, cancelledBy: quien }];
      order.shipment = {
        provider: 'manual', status: datos.estado, carrier: datos.carrier, service: 'Envío por fuera de la página',
        cost: order.shippingCost, trackingNumber: datos.guia || order.reference, createdAt: ahora, manual: { at: ahora, por: quien },
      };
      order.tracking.push({ status: datos.estado, description: `${etiquetaEnvio(datos.estado)} con ${datos.carrier}.`, occurredAt: ahora });
      order.alerta = undefined;
      order.sinExistencias = undefined;
      order.status = derivarEstado(order.payment, order.shipment);
      registrar(order, {
        type: 'cierre_manual',
        actor: 'admin',
        message: `${quien} cerró el pedido a mano: ${recienPagado ? 'confirmó el pago y ' : ''}lo envió con ${datos.carrier}${datos.guia ? ` (guía ${datos.guia})` : ''}, sin comprar guía desde la página${detalle ? `. ${detalle}` : ''}.`,
      });
      return order;
    });

    if (cerrado && recienPagado) enviarSinFallar(enviarCompraMeta(cerrado.id), 'compra a Meta');
    if (cerrado && datos.avisarCliente) {
      if (recienPagado) enviarSinFallar(correoComprobante(cerrado), 'comprobante de pago');
      if (datos.guia) enviarSinFallar(correoEnvio(cerrado), 'guía registrada a mano');
    }
    if (cerrado && reactivar && !(await volverAApartar(cerrado))) {
      // Ya se despachó: no falta guía ni hay que devolver dinero, solo cuadrar las existencias.
      await orders.update(orderId, (order) => {
        order.sinExistencias = undefined;
        order.alerta = 'Se cerró a mano, pero el inventario ya no tenía unidades: revisa las existencias de sus productos.';
        return order;
      });
    }
    return orders.byId(orderId);
  } finally {
    await liberar();
  }
}

/** Devuelve el envío al seguimiento de la transportadora (deja de ser «a mano»). */
export async function volverAlSeguimientoAutomatico(orderId: string, quien: string): Promise<Order | null> {
  return orders.update(orderId, (order) => {
    if (!order.shipment?.manual) return order;
    order.shipment.manual = undefined;
    registrar(order, { type: 'seguimiento_automatico', actor: 'admin', message: `${quien} devolvió el envío al seguimiento automático de la transportadora.` });
    return order;
  });
}

/** Anota una novedad en el pedido (queda en la historia). Con `comoAlerta`, además queda en rojo hasta que alguien la revise. */
export async function registrarNovedad(orderId: string, quien: string, nota: string, comoAlerta: boolean): Promise<Order | null> {
  const texto = nota.trim().slice(0, 500);
  if (!texto) throw new OrderError('Escribe qué pasó.', 'nota_requerida');
  return orders.update(orderId, (order) => {
    registrar(order, { type: 'novedad', actor: 'admin', message: `Novedad anotada por ${quien}: ${texto}` });
    if (comoAlerta) order.alerta = `Novedad: ${texto}`;
    return order;
  });
}

// -------------------------------------------------------------- expiración

/**
 * Pregunta a Wompi, con la llave privada, qué pasó con el pago de un pedido. A diferencia de `getStatus`, exige que
 * la transacción aprobada sea de la referencia del pedido y por el monto EXACTO: un abono distinto no aprueba nada
 * (queda como alerta para revisar a mano).
 */
async function estadoVerificadoWompi(pedido: Order): Promise<'approved' | 'declined' | 'pending' | 'monto' | 'sin_intento'> {
  const txs = await transaccionesPorReferencia(pedido.payment.reference);
  const propias = txs.filter((t) => t.reference === pedido.payment.reference);
  if (propias.length === 0) return 'sin_intento';
  const aprobada = propias.find((t) => t.status === 'approved');
  if (aprobada) return aprobada.amountInCents === toCents(pedido.total) ? 'approved' : 'monto';
  if (propias.every((t) => t.status === 'declined')) return 'declined';
  return 'pending';
}

/**
 * Red de seguridad contra webhooks perdidos: revisa los pedidos Wompi que siguen sin pago confirmado pasados unos
 * minutos y los aprueba si Wompi dice que sí cobró. Se corre cada pocos minutos (instrumentation-node.ts) y también
 * dentro del cron diario, para que un cliente que pagó y cerró la pestaña no espere horas por su guía.
 */
export async function conciliarWompiPendientes(): Promise<{ revisados: number; aprobados: number }> {
  if (!wompiProvider.isConfigured()) return { revisados: 0, aprobados: 0 };
  const lista = await orders.list({ limite: 300 });
  const hace = Date.now() - 3 * 60_000;
  const candidatos = lista.filter(
    (o) =>
      o.payment.method === 'WOMPI' &&
      o.payment.status === 'pending' &&
      new Date(o.createdAt).getTime() < hace &&
      new Date(o.expiresAt).getTime() > Date.now()
  );
  let aprobados = 0;
  for (const pedido of candidatos) {
    try {
      const estado = await estadoVerificadoWompi(pedido);
      if (estado === 'approved') {
        await aprobarPago(pedido.id, 'webhook');
        aprobados++;
      } else if (estado === 'monto') {
        await marcarAlertaMonto(pedido.id);
      }
    } catch (error) {
      console.error(`[orchestrator] no se pudo conciliar ${pedido.reference}:`, error);
    }
  }
  return { revisados: candidatos.length, aprobados };
}

async function marcarAlertaMonto(orderId: string): Promise<void> {
  await orders.update(orderId, (order) => {
    if (order.alerta) return order;
    order.alerta = 'Wompi cobró un monto distinto al del pedido. No se aprobó solo: revisar en el panel de Wompi.';
    registrar(order, { type: 'pago_monto_no_coincide', actor: 'sistema', message: order.alerta });
    return order;
  });
}

/**
 * Expira los pedidos cuyo pago nunca llegó.
 *
 * Antes de expirar uno consulta el estado real en la pasarela: PSE puede
 * quedarse en `PENDING` varios minutos y matar un pedido que sí se pagó sería
 * peor que dejarlo abierto de más.
 */
export async function expirarPendientes(): Promise<{ expirados: number; rescatados: number }> {
  const vencidos = await pedidosVencidos();
  let expirados = 0;
  let rescatados = 0;

  for (const pedido of vencidos) {
    const proveedor = paymentProviderById(pedido.payment.provider);
    if (!proveedor.requiresManualVerification && proveedor.id !== 'cod' && pedido.payment.method !== 'COD') {
      try {
        const estado =
          pedido.payment.method === 'WOMPI'
            ? await estadoVerificadoWompi(pedido)
            : await proveedor.getStatus(pedido.payment.intentId ?? pedido.payment.reference);
        if (estado === 'monto') {
          await marcarAlertaMonto(pedido.id);
          continue; // no se expira: una persona debe mirarlo
        }
        if (estado === 'approved') {
          await aprobarPago(pedido.id, 'webhook');
          rescatados++;
          continue;
        }
        if (estado === 'pending') continue; // sigue vivo, se revisa después
      } catch (error) {
        console.error(`[orchestrator] no se pudo consultar el pago de ${pedido.reference}:`, error);
        continue; // ante la duda, no se expira
      }
    }

    let vencio = false;
    let devolver = false;
    await orders.update(pedido.id, (order) => {
      vencio = order.payment.status === 'pending';
      if (!vencio) return order;
      // Si ya había vencido antes (y desde el panel se le dio otro plazo), sus unidades ya están devueltas.
      devolver = !order.reservaDevuelta;
      order.payment.status = 'expired';
      order.reservaDevuelta = true;
      order.status = derivarEstado(order.payment, order.shipment);
      registrar(order, {
        type: 'pedido_expirado',
        actor: 'sistema',
        message: 'Expiró el plazo de pago sin recibir el abono.',
      });
      return order;
    });
    if (!vencio) continue;
    if (devolver) {
      await liberarInventario(unidadesDe(pedido));
      if (pedido.coupon) await liberarUsoCupon(pedido.coupon.id);
    }
    expirados++;
  }

  return { expirados, rescatados };
}

export type { PaymentMethodId };
