/**
 * GET /api/admin/orders — bandeja de pedidos del panel.
 *
 * Del más nuevo al más viejo. Lo que espera una acción se ve en la pestaña «Por hacer», no moviendo pedidos de sitio.
 */

import { autorizarAdmin, fallo, ok } from '@/lib/api';
import { almacenamiento, orders } from '@/lib/orders/store';
import { etiquetaEnvioPedido, etiquetaEstadoPedido, regalosDelPedido, type Order } from '@/lib/orders/types';
import { paymentProvider } from '@/lib/payments';
import { shippingProvider } from '@/lib/shipping';
import { sincronizarSeguimientos } from '@/lib/orders/orchestrator';
import { tomarCandado } from '@/lib/orders/candado';

export const dynamic = 'force-dynamic';

function resumen(order: Order) {
  return {
    id: order.id,
    reference: order.reference,
    orderNumber: order.orderNumber ?? null,
    createdAt: order.createdAt,
    expiresAt: order.expiresAt,
    status: order.status,
    statusLabel: etiquetaEstadoPedido(order),
    cliente: `${order.customer.nombre} ${order.customer.apellido}`,
    email: order.customer.email,
    telefono: order.customer.telefono,
    // De selectedQuote, no de shipment: selectedQuote existe desde que se
    // crea el pedido, shipment recién existe después de aprobar el pago —
    // el botón "generar guía"/"marcar listo" tiene que verse ANTES de eso.
    esRecogerEnTienda: order.selectedQuote.provider === 'pickup',
    destino: `${order.address.ciudad}, ${order.address.departamento}`,
    direccion: [order.address.direccion, order.address.barrio].filter(Boolean).join(', '),
    total: order.total,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    regalos: regalosDelPedido(order).map((r) => r.name),
    apoyoEnvio: order.discount ?? 0,
    envioElegido: order.selectedQuote.carrier,
    metodo: order.payment.method,
    pagoEstado: order.payment.status,
    pagoReferencia: order.payment.reference,
    declaradoEn: order.payment.declaredAt,
    aprobadoEn: order.payment.approvedAt,
    verificadoPor: order.payment.verifiedBy,
    nota: order.payment.notes,
    alerta: order.alerta ?? null,
    esPrueba: Boolean(order.esPrueba),
    envio: order.shipment
      ? {
          carrier: order.shipment.carrier,
          service: order.shipment.service,
          trackingNumber: order.shipment.trackingNumber,
          status: order.shipment.status,
          statusLabel: etiquetaEnvioPedido(order.shipment),
          codAmount: order.shipment.codAmount,
          codSettledAt: order.shipment.codSettledAt,
          labelUrl: order.shipment.labelUrl,
          proveedor: order.shipment.provider,
          pickup: order.shipment.pickup,
          anulada: order.shipment.anulada,
          manual: order.shipment.manual,
          consultadaAt: order.shipment.consultadaAt,
          creadaAt: order.shipment.createdAt,
          carrierCode: order.shipment.carrierCode ?? order.selectedQuote.id.split(':')[1],
          ultimo: [...order.tracking].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0],
          // Solo una guía recién generada de una transportadora real se puede anular o recoger.
          puedeModificar: !order.shipment.anulada && order.shipment.status === 'created' && order.shipment.provider !== 'pickup' && order.shipment.provider !== 'local',
          cost: order.shipment.cost,
          // Solo se manda si de verdad difiere de lo cotizado — evita que el
          // panel muestre un número "distinto" cuando en realidad coincide.
          actualCost:
            order.shipment.actualCost != null && order.shipment.actualCost !== order.shipment.cost + (order.discount ?? 0)
              ? order.shipment.actualCost
              : undefined,
        }
      : null,
    lineas: order.lines.map((l) => ({
      name: l.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      color: l.color,
      size: l.size,
    })),
    timeline: order.timeline,
  };
}

async function refrescarEnvios(): Promise<void> {
  try {
    const liberar = await tomarCandado('envios-panel', 60);
    if (!liberar) return;
    try {
      await sincronizarSeguimientos(8, 2 * 60_000);
    } finally {
      await liberar();
    }
  } catch (error) {
    console.warn('[admin] no se pudo refrescar el seguimiento:', error);
  }
}

export async function GET(request: Request) {
  const noAutorizado = await autorizarAdmin(request);
  if (noAutorizado) return noAutorizado;

  try {
    const url = new URL(request.url);
    // Con el panel abierto los envíos se consultan más seguido (cada guía, máximo una vez cada 2 minutos), sin que la
    // pantalla tenga que esperar a la transportadora: lo nuevo aparece en el siguiente refresco.
    void refrescarEnvios();
    const filtro = url.searchParams.get('status');
    const limite = Number(url.searchParams.get('limit')) || 200;

    let lista = await orders.list({ limite });
    if (filtro) lista = lista.filter((o) => o.status === filtro);

    lista.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const reales = lista.filter((o) => !o.esPrueba);
    const porVerificar = reales.filter((o) => o.status === 'payment_in_review').length;
    const pagadosSinGuia = reales.filter((o) => o.payment.status === 'approved' && !o.shipment).length;
    const recaudosPendientes = reales.filter(
      (o) => o.payment.method === 'COD' && o.shipment?.status === 'delivered' && !o.shipment.codSettledAt
    ).length;

    return ok({
      resumen: { total: reales.length, porVerificar, pagadosSinGuia, recaudosPendientes, conAlerta: reales.filter((o) => o.alerta).length },
      // Diagnóstico: si el almacenamiento no es apto, el checkout está
      // rechazando pedidos y el operador tiene que enterarse aquí, no por un
      // cliente molesto.
      sistema: {
        almacenamiento: almacenamiento(),
        pagos: paymentProvider().id,
        envios: shippingProvider().id,
      },
      orders: lista.map(resumen),
    });
  } catch (error) {
    return fallo(error, 'GET /api/admin/orders');
  }
}
