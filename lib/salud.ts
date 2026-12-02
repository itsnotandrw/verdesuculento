/**
 * «Salud de la tienda»: reglas fijas que revisan pedidos, publicaciones, promociones y resultados, y dicen qué
 * arreglar y dónde. Cada aviso debe poder resolverse desde el panel; lo que no, se marca para el desarrollador.
 * Es una función pura (recibe los datos): se puede probar sola y, más adelante, mandar por correo.
 */

import { vigente, type PromoConfig } from '@/lib/promotions';
import type { Order } from '@/lib/orders/types';
import type { Product } from '@/types';

export interface Aviso {
  id: string;
  nivel: 'urgente' | 'mejorar' | 'desarrollador';
  titulo: string;
  detalle: string;
  /** Dónde se arregla (sin enlace: no se resuelve desde el panel). */
  enlace?: { href: string; texto: string; externo?: boolean };
}

export interface DatosSalud {
  pedidos: Order[];
  productos: Product[];
  promos: PromoConfig;
  agotados: string[];
  /** Un elemento por día, el último es hoy. Mínimo 8 para comparar visitas. */
  trafico: Array<{ pv: number; unicos: number; campos: Record<string, number> }>;
  /** Errores del servidor en las últimas 24 horas. */
  errores: number;
  ahora?: Date;
}

const HORA = 3_600_000;
const DIA = 24 * HORA;
const DIAS_ESTANCADO = 5;

const varios = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;
const nombres = (lista: string[]) => `${lista.slice(0, 3).join(', ')}${lista.length > 3 ? ` y ${lista.length - 3} más` : ''}`;

export function analizarTienda({ pedidos, productos, promos, agotados, trafico, errores, ahora = new Date() }: DatosSalud): Aviso[] {
  const avisos: Aviso[] = [];
  const t = ahora.getTime();
  const hace = (iso?: string) => (iso ? t - new Date(iso).getTime() : 0);
  const aVentas = (texto: string) => ({ href: '/admin/pedidos', texto });

  // ---------- ventas (los pedidos de prueba no cuentan)
  const reales = pedidos.filter((o) => !o.esPrueba);

  const porVerificar = reales.filter((o) => o.payment.status === 'in_review');
  if (porVerificar.length) {
    const horas = Math.floor(Math.max(...porVerificar.map((o) => hace(o.payment.declaredAt ?? o.createdAt))) / HORA);
    avisos.push({ id: 'verificar', nivel: 'urgente', titulo: `${varios(porVerificar.length, 'pago por verificar', 'pagos por verificar')}`, detalle: `${nombres(porVerificar.map((o) => o.reference))}. ${horas >= 1 ? `El más antiguo espera hace ${varios(horas, 'hora', 'horas')}.` : 'Acaba de llegar.'} Mira el abono en la cuenta y apruébalo.`, enlace: aVentas('Revisar') });
  }
  const sinGuia = reales.filter((o) => o.status === 'paid' && !o.shipment && hace(o.payment.approvedAt ?? o.createdAt) > HORA / 4);
  if (sinGuia.length) {
    avisos.push({ id: 'sin-guia', nivel: 'urgente', titulo: varios(sinGuia.length, 'pedido pagado sin guía', 'pedidos pagados sin guía'), detalle: `${nombres(sinGuia.map((o) => o.reference))}. Genera la guía (o confirma el contra entrega) para poder despachar.`, enlace: aVentas('Generar guía') });
  }
  const conAlerta = reales.filter((o) => o.alerta && !o.shipment?.anulada);
  if (conAlerta.length) {
    avisos.push({ id: 'alertas', nivel: 'urgente', titulo: varios(conAlerta.length, 'pedido con alerta de pago', 'pedidos con alerta de pago'), detalle: `${conAlerta[0].reference}: ${conAlerta[0].alerta}`, enlace: aVentas('Revisar') });
  }
  const canceladas = reales.filter((o) => o.shipment?.anulada);
  if (canceladas.length) {
    avisos.push({ id: 'guia-cancelada', nivel: 'urgente', titulo: varios(canceladas.length, 'pedido con la guía cancelada', 'pedidos con la guía cancelada'), detalle: `${nombres(canceladas.map((o) => o.reference))}. Registra la guía nueva con «Cambiar guía»: el comprador no puede rastrear la anterior.`, enlace: aVentas('Cambiar guía') });
  }
  const sinRecoger = reales.filter((o) => o.shipment && !o.shipment.anulada && o.shipment.status === 'created' && o.shipment.provider !== 'pickup' && o.shipment.provider !== 'local' && hace(o.shipment.createdAt) > DIA);
  if (sinRecoger.length) {
    avisos.push({ id: 'sin-recoger', nivel: 'urgente', titulo: varios(sinRecoger.length, 'paquete sin recoger hace más de un día', 'paquetes sin recoger hace más de un día'), detalle: `${nombres(sinRecoger.map((o) => o.reference))}. Revisa la recogida o lleva el paquete a un punto de la transportadora.`, enlace: aVentas('Revisar') });
  }
  // La guía cancelada ya tiene su propio aviso: no se repite como alerta ni como envío demorado.
  const problemas = reales.filter((o) => o.shipment && ['incident', 'returned'].includes(o.shipment.status));
  if (problemas.length) {
    avisos.push({ id: 'novedad', nivel: 'urgente', titulo: varios(problemas.length, 'envío con novedad o devuelto', 'envíos con novedad o devueltos'), detalle: `${nombres(problemas.map((o) => o.reference))}. Habla con la transportadora y con el cliente.`, enlace: aVentas('Ver pedido') });
  }
  const estancados = reales.filter((o) => o.shipment && !o.shipment.anulada && ['picked_up', 'in_transit', 'out_for_delivery'].includes(o.shipment.status) && hace(o.shipment.createdAt) > DIAS_ESTANCADO * DIA);
  if (estancados.length) {
    const dias = Math.floor(Math.max(...estancados.map((o) => hace(o.shipment!.createdAt))) / DIA);
    avisos.push({ id: 'estancados', nivel: 'mejorar', titulo: varios(estancados.length, 'envío lleva demasiado sin entregarse', 'envíos llevan demasiado sin entregarse'), detalle: `${nombres(estancados.map((o) => o.reference))}: hasta ${dias} días desde la guía. Si ya se entregó, actualízalo.`, enlace: aVentas('Actualizar') });
  }

  // ---------- publicaciones visibles
  const visibles = productos.filter((p) => p.activo !== false);
  const aPublicacion = (lista: Product[], texto: string) => ({ href: lista.length === 1 ? `/admin/catalogo/${lista[0].id}` : '/admin/catalogo', texto });
  const regla = (id: string, lista: Product[], uno: string, muchos: string, consejo: string) => {
    if (lista.length) avisos.push({ id, nivel: 'mejorar', titulo: varios(lista.length, uno, muchos), detalle: `${nombres(lista.map((p) => p.name))}. ${consejo}`, enlace: aPublicacion(lista, 'Corregir') });
  };
  regla('sin-foto', visibles.filter((p) => p.images.length === 0), 'publicación sin foto', 'publicaciones sin foto', 'Sin foto casi nadie compra.');
  regla('precio', visibles.filter((p) => p.price < 3000), 'publicación con un precio muy bajo', 'publicaciones con precios muy bajos', 'Confirma que no falte un cero.');
  regla('agotados', visibles.filter((p) => agotados.includes(p.id)), 'publicación agotada', 'publicaciones agotadas', 'Repón las unidades u ocúltala.');
  regla('sin-altitud', visibles.filter((p) => p.category !== 'agroinsumos' && !p.altitud), 'planta sin altitud confirmada', 'plantas sin altitud confirmada', 'Con la altitud la tienda recomienda bien según el municipio.');

  // ---------- promociones
  const aCupones = (texto: string) => ({ href: '/admin/promociones?tab=cupones', texto });
  const cupones = promos.coupons.filter((c) => vigente(c, ahora));
  for (const c of cupones) {
    const enNombre = /(\d{1,2})$/.exec(c.code)?.[1];
    if (enNombre && Number(enNombre) !== c.pct) {
      avisos.push({ id: `codigo-${c.id}`, nivel: 'mejorar', titulo: `El cupón ${c.code} descuenta ${c.pct}%, no ${Number(enNombre)}%`, detalle: 'El comprador puede esperar el número del código. Cambia el código o el porcentaje.', enlace: aCupones('Corregir') });
    }
    if (c.usageLimit != null && (c.used ?? 0) >= c.usageLimit) {
      avisos.push({ id: `agotado-${c.id}`, nivel: 'mejorar', titulo: `El cupón ${c.code} ya no tiene usos disponibles`, detalle: 'Sigue anunciado, pero al pagar se rechaza. Amplía el límite o apágalo.', enlace: aCupones('Corregir') });
    }
  }
  const vencidos = [...promos.coupons.map((c) => ({ ...c, nombre: `cupón ${c.code}` })), ...promos.campaigns.map((c) => ({ ...c, nombre: `campaña ${c.name}` })), ...promos.promotions.map((c) => ({ ...c, nombre: `banner ${c.name}` }))]
    .filter((x) => x.active && x.endsAt && new Date(x.endsAt) < ahora);
  if (vencidos.length) {
    avisos.push({ id: 'vencidas', nivel: 'mejorar', titulo: varios(vencidos.length, 'promoción vencida sigue encendida', 'promociones vencidas siguen encendidas'), detalle: `${nombres(vencidos.map((x) => x.nombre))}. Ya no se muestran: apágalas o ponles nueva fecha.`, enlace: { href: '/admin/promociones', texto: 'Revisar' } });
  }
  const porVencer = promos.promotions.filter((p) => vigente(p, ahora) && p.endsAt && new Date(p.endsAt).getTime() - t < 2 * DIA);
  if (porVencer.length) {
    avisos.push({ id: 'banner', nivel: 'mejorar', titulo: 'Un banner del inicio está por vencer', detalle: `${nombres(porVencer.map((p) => p.name))}: vence en menos de 2 días.`, enlace: { href: '/admin/promociones', texto: 'Revisar' } });
  }
  if (!cupones.some((c) => c.kind === 'recompra')) {
    avisos.push({ id: 'recompra', nivel: 'mejorar', titulo: 'No tienes cupón de recompra', detalle: 'Crea un cupón de tipo «Recompra»: llega solo en el comprobante de pago para que el cliente vuelva a comprar en la página.', enlace: { href: '/admin/promociones?tab=cupones&crear=cupon', texto: 'Crear' } });
  }

  // ---------- resultados
  const semana = trafico.slice(-7);
  const alPago = semana.reduce((s, d) => s + (d.campos['p:/checkout'] ?? 0), 0);
  if (alPago >= 10 && !reales.some((o) => o.payment.status === 'approved' && hace(o.createdAt) < 7 * DIA)) {
    avisos.push({ id: 'sin-compras', nivel: 'urgente', titulo: 'Llegan al pago y nadie compra', detalle: `En 7 días se abrió ${alPago} veces el pago y no hay ninguna compra. Haz una compra de prueba y revisa qué preguntan por WhatsApp.`, enlace: { href: '/admin/metricas', texto: 'Ver métricas' } });
  }
  if (trafico.length >= 8) {
    const ayer = trafico[trafico.length - 2];
    const antes = trafico.slice(-8, -2).filter((d) => d.pv > 0);
    const promedio = antes.length >= 3 ? antes.reduce((s, d) => s + d.unicos, 0) / antes.length : 0;
    if (promedio >= 30 && ayer.unicos < promedio * 0.4) {
      avisos.push({ id: 'visitas', nivel: 'urgente', titulo: 'Ayer cayeron las visitas', detalle: `Entraron ${ayer.unicos} personas; lo normal eran unas ${Math.round(promedio)}. Revisa el saldo y el estado de tu campaña en Google Ads.`, enlace: { href: 'https://ads.google.com', texto: 'Abrir Google Ads', externo: true } });
    }
  }

  // ---------- lo que no se arregla desde el panel
  if (errores > 0) {
    avisos.push({ id: 'errores', nivel: 'desarrollador', titulo: `El sitio registró ${varios(errores, 'error', 'errores')} en las últimas 24 horas`, detalle: 'No necesitas hacer nada en el panel: avisa a tu desarrollador.' });
  }

  const orden = { urgente: 0, mejorar: 1, desarrollador: 2 };
  return avisos.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}
