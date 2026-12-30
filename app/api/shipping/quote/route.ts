/**
 * POST /api/shipping/quote — opciones de envío para un destino y un carrito.
 *
 * Toda llamada a APIs externas pasa por el servidor: las llaves del agregador
 * nunca llegan al navegador.
 */

import { getProductById } from '@/lib/catalog/store';
import { ValidationError, cuerpo, fail, fallo, lineasCarrito, ok, texto, limitarPeticion } from '@/lib/api';
import { env } from '@/lib/env';
import { armarPaquete, cotizar, logisticaDe, shippingProvider } from '@/lib/shipping';
import { campanasVigentes } from '@/lib/promo-servidor';
import { precioProducto } from '@/lib/promo-precios';
import type { OrderLine } from '@/lib/orders/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const desdeFicha = new URL(request.url).searchParams.has('ficha');
  const excedido = await limitarPeticion(request, desdeFicha ? 'cotizar-ficha' : 'cotizar');
  if (excedido) return excedido;

  try {
    const body = await cuerpo(request);

    const destination = {
      departamento: texto(body.departamento, 'el departamento', { max: 80 }),
      ciudad: texto(body.ciudad, 'la ciudad', { max: 80 }),
      codigoPostal: texto(body.codigoPostal, 'el código postal', { max: 12, requerido: false }),
    };

    const lineas = lineasCarrito(body.lines);
    const contraEntrega = body.cashOnDelivery === true;

    // El subtotal se calcula con el catálogo del servidor, no con lo que mande
    // el navegador, y con las mismas promociones con que se cobra: de él depende si el vivero paga parte del envío.
    const campanas = await campanasVigentes();
    const lines: OrderLine[] = [];
    for (const linea of lineas) {
      const producto = await getProductById(linea.productId);
      if (!producto) return fail(`El producto ${linea.productId} ya no está disponible.`, 400);
      lines.push({
        productId: producto.id,
        name: producto.name,
        color: linea.color,
        size: linea.size,
        qty: linea.qty,
        unitPrice: precioProducto(producto, linea.qty, campanas).unit,
        weightGrams: logisticaDe(producto.id, producto).weightGrams,
        lengthCm: logisticaDe(producto.id, producto).lengthCm,
        widthCm: logisticaDe(producto.id, producto).widthCm,
        heightCm: logisticaDe(producto.id, producto).heightCm,
      });
    }

    const subtotal = lines.reduce((suma, l) => suma + l.unitPrice * l.qty, 0);
    const parcel = armarPaquete(lines, subtotal);

    const quotes = await cotizar({
      destination,
      parcel,
      merchandiseValue: subtotal,
      cashOnDelivery: contraEntrega,
    });

    // La cobertura de contra entrega se resuelve aquí para que el checkout sepa
    // si puede ofrecer el método antes de mostrarlo.
    // El monto a recaudar es el total con envío, así que los límites del contra entrega se miden con la opción más barata.
    const costos = quotes.filter((q) => !q.costLabel).map((q) => q.cost);
    const envioMasBarato = costos.length > 0 ? Math.min(...costos) : 0;
    const cod = env.shipping.codEnabled
      ? await shippingProvider().codCoverage(destination, subtotal + envioMasBarato)
      : { available: false, fee: 0, settlementDays: 0, reason: 'Contra entrega no habilitado.' };

    return ok({
      quotes,
      subtotal,
      freeShippingFrom: env.shipping.freeShippingFrom,
      cod,
      parcel: {
        weightGrams: parcel.weightGrams,
        lengthCm: parcel.lengthCm,
        widthCm: parcel.widthCm,
        heightCm: parcel.heightCm,
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) return fail(error.message, 422);
    return fallo(error, 'POST /api/shipping/quote');
  }
}
