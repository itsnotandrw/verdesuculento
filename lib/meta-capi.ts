/**
 * API de conversiones de Meta: manda la compra desde el servidor, para que cuente aunque el navegador la bloquee o la
 * persona cierre la pestaña antes de que el píxel avise. SOLO SERVIDOR.
 *
 * Reglas (documentación oficial de Meta):
 *  - `event_id` + `event_name` iguales a los del píxel del navegador → Meta cuenta la compra una sola vez (48 h).
 *    El id es el resumen (SHA-256) de la referencia del pedido, el mismo que calcula `medirCompra` en el navegador.
 *  - Correo, teléfono, nombre y ciudad van normalizados y cifrados con SHA-256. La IP, el navegador, `fbp` y `fbc` NO se cifran.
 *  - Obligatorios en web: `action_source`, `event_source_url` y `client_user_agent`.
 *  - Solo se envía si el comprador no rechazó las cookies de anuncios (`order.atribucion` existe), nunca de pedidos de prueba,
 *    y nunca la referencia del pedido (es la llave para verlo).
 */

import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { env } from '@/lib/env';
import { baseUrl } from '@/lib/seo';
import { orders, registrar } from '@/lib/orders/store';
import type { Order } from '@/lib/orders/types';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Mismo id que el navegador: SHA-256 de la referencia, primeros 12 bytes en hexadecimal. */
export const idEventoCompra = (referencia: string) => sha(referencia).slice(0, 24);

const limpiar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export interface EventoCompraMeta {
  event_name: 'Purchase';
  event_time: number;
  event_id: string;
  event_source_url: string;
  action_source: 'website';
  user_data: Record<string, unknown>;
  custom_data: Record<string, unknown>;
}

/** Arma el evento de compra, o `null` si este pedido no debe enviarse. */
export function construirEventoCompra(o: Order, ahora = Date.now()): EventoCompraMeta | null {
  if (o.esPrueba) return null;
  if (!o.atribucion) return null; // rechazó las cookies o no hubo aviso: no se manda nada
  if (o.payment.status !== 'approved') return null;
  const t = Date.parse(o.payment.approvedAt ?? '') || ahora;
  // Meta rechaza toda la petición si un evento tiene más de 7 días.
  if (ahora - t > 6.5 * 86_400_000) return null;

  const a = o.atribucion;
  const digitos = o.customer.telefono.replace(/\D/g, '');
  const telefono = digitos.length === 10 ? `57${digitos}` : digitos; // celular colombiano → con indicativo de país
  const user: Record<string, unknown> = {
    em: [sha(o.customer.email.trim().toLowerCase())],
    ...(digitos.length >= 7 ? { ph: [sha(telefono)] } : {}),
    ...(limpiar(o.customer.nombre) ? { fn: [sha(limpiar(o.customer.nombre))] } : {}),
    ...(limpiar(o.customer.apellido) ? { ln: [sha(limpiar(o.customer.apellido))] } : {}),
    ...(limpiar(o.address.ciudad) ? { ct: [sha(limpiar(o.address.ciudad))] } : {}),
    country: [sha('co')],
    external_id: [sha(o.customer.email.trim().toLowerCase())],
    // Sin cifrar:
    ...(a.ip && isIP(a.ip) ? { client_ip_address: a.ip } : {}),
    client_user_agent: a.userAgent || 'desconocido',
    ...(a.fbp ? { fbp: a.fbp } : {}),
    ...(a.fbc ? { fbc: a.fbc } : {}),
  };

  return {
    event_name: 'Purchase',
    event_time: Math.floor(t / 1000),
    event_id: idEventoCompra(o.reference),
    // Igual que la que ve el píxel al contar la compra (no es la página del pedido).
    event_source_url: `${baseUrl()}/compra-confirmada`,
    action_source: 'website',
    user_data: user,
    custom_data: {
      currency: 'COP',
      value: o.total,
      content_type: 'product',
      content_ids: o.lines.map((l) => l.productId),
      contents: o.lines.map((l) => ({ id: l.productId, quantity: l.qty, item_price: l.unitPrice })),
      num_items: o.lines.reduce((s, l) => s + l.qty, 0),
    },
  };
}

export const metaConfigurado = () => Boolean(env.meta.pixelId && env.meta.token);

/** Envía la compra de un pedido ya aprobado. Idempotente: marca el pedido para no repetirla. Lanza si Meta rechaza. */
export async function enviarCompraMeta(orderId: string): Promise<void> {
  if (!metaConfigurado()) return;
  const o = await orders.byId(orderId);
  if (!o || o.metaCompraEnviada) return;
  const evento = construirEventoCompra(o);
  if (!evento) return;

  const url = `${env.meta.graphBase}/${env.meta.apiVersion}/${env.meta.pixelId}/events?access_token=${encodeURIComponent(env.meta.token)}`;
  const respuesta = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: [evento], ...(env.meta.testEventCode ? { test_event_code: env.meta.testEventCode } : {}) }),
  });
  if (!respuesta.ok) {
    // Nunca se registra la dirección con el token: solo el estado y el mensaje de Meta.
    throw new Error(`Meta respondió ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
  }
  await orders.update(orderId, (x) => {
    x.metaCompraEnviada = new Date().toISOString();
    registrar(x, { type: 'meta_compra', actor: 'sistema', message: 'Compra enviada a Meta (API de conversiones).' });
    return x;
  });
}
