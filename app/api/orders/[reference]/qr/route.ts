/**
 * GET /api/orders/[referencia]/qr — el QR de cobro Bre-B, solo para quien tiene un pedido por Bre-B pendiente de pago.
 *
 * El QR no está en /public a propósito: si cualquiera pudiera abrirlo, la gente pagaría sin hacer el pedido y la venta
 * no quedaría registrada. La referencia del pedido es la llave de acceso; sin un pedido Bre-B sin pagar no hay QR.
 * `?descargar=1` lo entrega como archivo para guardarlo en el celular.
 */

import { env } from '@/lib/env';
import { orders } from '@/lib/orders/store';
import { BREB_QR_PNG_BASE64 } from '@/data/breb-qr';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { reference: string } }) {
  const noEncontrado = () => new Response('No encontrado', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!env.payments.breb.qr || !BREB_QR_PNG_BASE64) return noEncontrado();
  if (!/^VS-[A-Z0-9]{4,12}$/.test(params.reference)) return noEncontrado();

  const pedido = await orders.byReference(params.reference).catch(() => null);
  if (!pedido || pedido.payment.method !== 'BREB' || ['approved', 'expired', 'declined', 'refunded'].includes(pedido.payment.status)) return noEncontrado();

  const descargar = new URL(request.url).searchParams.get('descargar') === '1';
  return new Response(Buffer.from(BREB_QR_PNG_BASE64, 'base64'), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="qr-pago-verde-suculento.png"`,
    },
  });
}
