/**
 * POST /api/orders — crea el pedido y su intento de pago.
 *
 * Recibe ids (de producto y de cotización), nunca montos: el total lo calcula
 * el servidor contra el catálogo y la tarifa vigente.
 */

import { ValidationError, cuerpo, email, fail, fallo, lineasCarrito, ok, telefono, texto } from '@/lib/api';
import { crearPedido } from '@/lib/orders/orchestrator';
import { orders, registrar } from '@/lib/orders/store';
import { toPublicOrder, type PaymentMethodId } from '@/lib/orders/types';
import type { PaymentContext } from '@/lib/payments';
import { ipDe, limitarCheckout } from '@/lib/ratelimit';
import { exigirRecaptcha } from '@/lib/recaptcha';

export const dynamic = 'force-dynamic';

const METODOS: PaymentMethodId[] = ['WOMPI', 'BREB', 'NEQUI', 'PSE', 'CARD', 'COD'];

export async function POST(request: Request) {
  try {
    if (!(await limitarCheckout(ipDe(request)))) {
      return fail('Demasiados pedidos seguidos desde esta conexión. Espera un minuto e intenta de nuevo.', 429);
    }

    const body = await cuerpo(request);
    const rechazo = await exigirRecaptcha(body.recaptchaToken, 'checkout', ipDe(request));
    if (rechazo) return rechazo;

    const metodo = texto(body.method, 'el método de pago', { max: 10 }).toUpperCase() as PaymentMethodId;
    if (!METODOS.includes(metodo)) return fail('Método de pago no válido.', 422);

    const contexto = (body.paymentContext ?? {}) as PaymentContext;

    const { order, intent } = await crearPedido(
      {
        customer: {
          nombre: texto(body.nombre, 'el nombre', { max: 60 }),
          apellido: texto(body.apellido, 'el apellido', { max: 60 }),
          email: email(body.email),
          telefono: telefono(body.telefono),
          // Requerido en el servidor, no solo en el checkout: TCC rechaza la
          // guía sin la cédula/NIT del destinatario ("NIT/CC destino no puede
          // ser vacío", probado contra su API real), y confiar solo en la
          // validación del navegador dejaría ese hueco abierto a cualquiera
          // que llame a esta API directamente.
          documento: texto(body.documento, 'la cédula o NIT', { max: 20 }),
        },
        address: {
          departamento: texto(body.departamento, 'el departamento', { max: 80 }),
          ciudad: texto(body.ciudad, 'la ciudad', { max: 80 }),
          direccion: texto(body.direccion, 'la dirección', { max: 160 }),
          barrio: texto(body.barrio, 'el barrio', { max: 100, requerido: false }),
          codigoPostal: texto(body.codigoPostal, 'el código postal', { max: 12, requerido: false }),
          notas: texto(body.notas, 'las notas', { max: 300, requerido: false }),
        },
        lines: lineasCarrito(body.lines),
        quoteId: texto(body.quoteId, 'la opción de envío', { max: 80 }),
        method: metodo,
        couponCode: texto(body.couponCode, 'el cupón', { max: 40, requerido: false }) || undefined,
      },
      contexto
    );

    if (body.autorizaDatos === true) {
      // Constancia de la autorización de datos; si no se puede anotar, el pedido sigue su curso.
      await orders
        .update(order.id, (o) => { registrar(o, { type: 'autorizacion_datos', actor: 'cliente', message: 'Autorizó el tratamiento de datos según la política publicada en /privacidad.' }); return o; })
        .catch(() => undefined);
    }

    // Identificadores de Meta (solo si no rechazó las cookies de anuncios): se validan el formato y el tamaño.
    const atrib = body.atribucion as { fbp?: unknown; fbc?: unknown } | null | undefined;
    if (atrib && typeof atrib === 'object') {
      const fbp = typeof atrib.fbp === 'string' && /^fb\.\d\.\d{10,14}\.\d{4,20}$/.test(atrib.fbp) ? atrib.fbp : undefined;
      const fbc = typeof atrib.fbc === 'string' && /^fb\.\d\.\d{10,14}\.[A-Za-z0-9_-]{10,400}$/.test(atrib.fbc) ? atrib.fbc : undefined;
      const ip = ipDe(request);
      const userAgent = request.headers.get('user-agent')?.slice(0, 300) || undefined;
      await orders
        .update(order.id, (o) => { o.atribucion = { fbp, fbc, ip: ip && ip !== 'desconocida' ? ip : undefined, userAgent }; return o; })
        .catch(() => undefined);
    }

    if (body.porEnlace === true) {
      await orders
        .update(order.id, (o) => { registrar(o, { type: 'origen_enlace', actor: 'cliente', message: 'Llegó por un enlace de compra del vivero.' }); return o; })
        .catch(() => undefined);
    }

    return ok({ order: toPublicOrder(order), intent }, 201);
  } catch (error) {
    if (error instanceof ValidationError) return fail(error.message, 422);
    return fallo(error, 'POST /api/orders');
  }
}
