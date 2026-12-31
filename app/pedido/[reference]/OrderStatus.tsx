'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatCOP } from '@/data/catalog';
import { DIRECCION_RECOGIDA } from '@/lib/shipping/constants';
import BotonCatalogo from '@/components/BotonCatalogo';
import { medirCompra } from '@/lib/google-ads';
import { useCart } from '@/context/CartContext';

interface PublicOrder {
  reference: string;
  createdAt: string;
  expiresAt: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference: string;
  shipmentStatus: string;
  carrier?: string;
  trackingNumber?: string;
  etaLabel: string;
  total: number;
  subtotal: number;
  shippingCost: number;
  couponDiscount?: number;
  couponCode?: string;
  regalos?: string[];
  envioPorConfirmar?: boolean;
  guiaEnCambio?: boolean;
  lines: Array<{ name: string; qty: number; unitPrice: number; listPrice?: number; promo?: string; color: string; size: string }>;
  destino: string;
  tracking: Array<{ status: string; description: string; occurredAt: string; location?: string }>;
}

interface Instrucciones {
  brebKey: string;
  keyType: string;
  holder: string;
  bank: string;
  nequi: string | null;
  qrUrl: string | null;
}

const TONO: Record<string, 'wait' | 'ok' | 'bad'> = {
  awaiting_payment: 'wait',
  payment_in_review: 'wait',
  paid: 'ok',
  shipped: 'ok',
  delivered: 'ok',
  cancelled: 'bad',
  expired: 'bad',
};

const ETIQUETA: Record<string, string> = {
  awaiting_payment: 'Esperando pago',
  payment_in_review: 'Verificando pago',
  paid: 'Pago confirmado',
  shipped: 'En camino',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

/**
 * En la máquina de estados, un pedido "listo para recoger" es técnicamente
 * `shipped`/idéntico a un envío real -- corrige el texto solo para mostrar,
 * sin inventar un estado nuevo (ver la misma decisión en
 * lib/orders/types.ts, etiquetaEstadoPedido/etiquetaEnvioPedido).
 */
function etiquetaEstadoCliente(pedido: PublicOrder): string {
  if (pedido.carrier === 'Recoger en tienda') {
    if (pedido.status === 'shipped') return 'Listo para recoger';
    if (pedido.status === 'delivered') return 'Recogido';
  }
  // Contra entrega sin guía todavía: el vivero primero confirma el pedido con el cliente por WhatsApp.
  if (pedido.paymentMethod === 'COD' && pedido.status === 'paid' && pedido.shipmentStatus === 'not_created') return 'Por confirmar';
  // Con guía pero sin recoger todavía no va en camino.
  if (pedido.status === 'shipped' && (pedido.guiaEnCambio || pedido.shipmentStatus === 'created')) return 'Preparando envío';
  return ETIQUETA[pedido.status] ?? pedido.status;
}

function fecha(iso: string) {
  return new Date(iso).toLocaleString('es-CO', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export default function OrderStatus({
  inicial,
  instrucciones,
  requiereVerificacionManual,
  urlWompi = null,
}: {
  inicial: PublicOrder;
  instrucciones: Instrucciones | null;
  requiereVerificacionManual: boolean;
  /** Checkout de Wompi para completar (o reintentar) el pago de un pedido pendiente. */
  urlWompi?: string | null;
}) {
  const [pedido, setPedido] = useState<PublicOrder>(inicial);
  const [declarando, setDeclarando] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);

  const esperandoPago = pedido.paymentStatus === 'pending';
  const enRevision = pedido.paymentStatus === 'in_review';
  const esRecogerEnTienda = pedido.carrier === 'Recoger en tienda';
  const codPorConfirmar = pedido.paymentMethod === 'COD' && pedido.paymentStatus === 'approved' && pedido.shipmentStatus === 'not_created' && !esRecogerEnTienda;

  // Cuando este pedido queda pagado (o avisado), recién ahí se descuenta del carrito.
  const { listo, resolverPedido, count } = useCart();
  useEffect(() => {
    if (listo) resolverPedido(pedido.reference, pedido.paymentStatus, pedido.status);
  }, [listo, resolverPedido, pedido.reference, pedido.paymentStatus, pedido.status]);
  const cerradoSinPago = pedido.paymentStatus === 'declined' || pedido.paymentStatus === 'expired';

  // Google Ads: la compra se cuenta cuando el pago queda aprobado (una sola vez, en el navegador que hizo el pedido).
  useEffect(() => {
    if (pedido.paymentStatus === 'approved') medirCompra(pedido.reference, pedido.total);
  }, [pedido.paymentStatus, pedido.reference, pedido.total]);

  // Al volver de Wompi llega ?id=<transacción>: se verifica de inmediato con Wompi (sin esperar al aviso automático)
  useEffect(() => {
    if (pedido.paymentMethod !== 'WOMPI' || pedido.paymentStatus !== 'pending') return;
    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) return;
    fetch('/api/payments/wompi/confirmar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: pedido.reference, transactionId: id }),
    })
      .then(() => fetch(`/api/orders/${pedido.reference}`, { cache: 'no-store' }))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.order) setPedido(d.order); })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mientras el pago no esté resuelto se refresca solo: si el operador aprueba
  // desde el panel, el cliente lo ve sin recargar.
  useEffect(() => {
    if (!esperandoPago && !enRevision) return;

    const intervalo = setInterval(async () => {
      try {
        // Con Wompi se pregunta el estado real a la pasarela (respaldo del aviso automático)
        if (pedido.paymentMethod === 'WOMPI') {
          await fetch(`/api/payments/status/${encodeURIComponent(pedido.paymentReference)}`, { cache: 'no-store' }).catch(() => undefined);
        }
        const respuesta = await fetch(`/api/orders/${pedido.reference}`, { cache: 'no-store' });
        if (!respuesta.ok) return;
        const datos = await respuesta.json();
        if (datos.order) setPedido(datos.order);
      } catch {
        // Sin conexión no pasa nada: se reintenta en el siguiente ciclo.
      }
    }, pedido.paymentMethod === 'WOMPI' ? 5_000 : 15_000);

    return () => clearInterval(intervalo);
  }, [pedido.reference, pedido.paymentMethod, pedido.paymentReference, esperandoPago, enRevision]);

  const copiar = async (texto: string, llave: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(llave);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      setCopiado(null);
    }
  };

  const declararPago = async () => {
    setDeclarando(true);
    try {
      const respuesta = await fetch(`/api/orders/${pedido.reference}/declarar-pago`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const datos = await respuesta.json();
      if (respuesta.ok && datos.order) setPedido(datos.order);
    } finally {
      setDeclarando(false);
    }
  };

  return (
    <div className="page-section" style={{ paddingTop: 120 }}>
      <div className="container" style={{ maxWidth: 860 }}>
        {/* --- encabezado --- */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 12 }}>
          <div className="eyebrow">PEDIDO {pedido.reference}</div>
          <span className="status-pill" data-tone={TONO[pedido.status] ?? 'wait'}>
            {etiquetaEstadoCliente(pedido)}
          </span>
        </div>

        <h1 className="display" style={{ fontSize: 'clamp(38px, 8vw, 68px)', marginBottom: 16, lineHeight: 1.05 }}>
          {esperandoPago && 'Falta un paso'}
          {enRevision && (
            <>
              Verificando tu pago<em style={{ color: 'var(--accent)' }}>.</em>
            </>
          )}
          {pedido.paymentStatus === 'approved' && pedido.shipmentStatus === 'delivered' && (
            <>
              Entregado<em style={{ color: 'var(--accent)' }}>.</em>
            </>
          )}
          {pedido.paymentStatus === 'approved' && pedido.shipmentStatus !== 'delivered' && (
            <>
              ¡Gracias por tu compra<em style={{ color: 'var(--accent)' }}>!</em>
            </>
          )}
          {(pedido.paymentStatus === 'declined' || pedido.paymentStatus === 'expired') && 'Pedido cerrado'}
        </h1>

        <p style={{ color: 'var(--fg-dim)', lineHeight: 1.65, marginBottom: 40, maxWidth: 560 }}>
          {esperandoPago && pedido.paymentMethod === 'WOMPI' &&
            'Tu pedido está reservado. Completa el pago en la página segura de Wompi; apenas se confirme, despachamos tu planta. Si ya pagaste, esta página se actualiza sola.'}
          {esperandoPago && pedido.paymentMethod !== 'WOMPI' &&
            'Transfiere el valor exacto a la llave del vivero usando la referencia de abajo. Apenas veamos el abono, despachamos tu planta.'}
          {enRevision &&
            'Ya registramos tu aviso. Estamos confirmando el abono en la cuenta; en cuanto aparezca, tu pedido pasa a despacho y te avisamos por correo.'}
          {pedido.paymentStatus === 'approved' && esRecogerEnTienda &&
            `Tu pedido está confirmado. Te avisamos por correo o WhatsApp cuando esté listo para recoger en ${DIRECCION_RECOGIDA.direccion}, ${DIRECCION_RECOGIDA.ciudad}.`}
          {codPorConfirmar &&
            `Recibimos tu pedido. Te escribiremos por WhatsApp para confirmarlo y verificar tu dirección antes de despacharlo. Pagarás ${pedido.total.toLocaleString('es-CO')} COP en efectivo al recibirlo.`}
          {pedido.paymentStatus === 'approved' && !esRecogerEnTienda && !codPorConfirmar &&
            `Tu pedido está confirmado y viaja a ${pedido.destino}. Cada planta sale empacada para el viaje y con garantía de planta viva.`}
          {pedido.paymentStatus === 'declined' && 'Este pedido fue cancelado. Si crees que es un error, escríbenos y lo revisamos.'}
          {pedido.paymentStatus === 'expired' && 'Venció el plazo de pago y liberamos el pedido. Puedes volver a armarlo cuando quieras.'}
        </p>

        {cerradoSinPago && count > 0 && (
          <div className="pay-panel" style={{ marginBottom: 32 }}>
            <p style={{ fontSize: 14, marginBottom: 14, lineHeight: 1.55 }}>Tus productos siguen en el carrito.</p>
            <Link href="/checkout" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              Intentar de nuevo <span className="btn-arrow">→</span>
            </Link>
          </div>
        )}

        {/* --- pago con Wompi --- */}
        {urlWompi && esperandoPago && (
          <div className="pay-panel" style={{ marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <div className="eyebrow" style={{ margin: 0 }}>Pagar con Wompi</div>
              <span className="badge-inline">Tarjeta, PSE, Nequi o Bancolombia</span>
            </div>
            <a href={urlWompi} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              Pagar {pedido.total.toLocaleString('es-CO')} COP con Wompi <span className="btn-arrow">→</span>
            </a>
            <p style={{ fontSize: 12, color: 'var(--fg-mute)', marginTop: 12, lineHeight: 1.55 }}>
              Pagas en la página segura de Wompi; tus datos de pago no pasan por nuestro sitio. Si ya pagaste y esta página no cambia,
              espera unos segundos: la confirmación llega sola.
            </p>
            <div style={{ marginTop: 16, display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="spinner-sm" />
              <span style={{ fontSize: 13, color: 'var(--fg-dim)' }}>Esperando la confirmación del pago…</span>
            </div>
          </div>
        )}

        {/* --- instrucciones de pago Bre-B --- */}
        {instrucciones && (esperandoPago || enRevision) && (
          <div className="pay-panel" style={{ marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
              <div className="eyebrow" style={{ margin: 0 }}>Pagar con Bre-B</div>
              <span className="badge-inline">Desde cualquier banco o billetera</span>
            </div>

            {instrucciones.qrUrl ? (
              <>
                {/* Valor exacto, grande: ni la llave ni el QR lo traen, quien paga debe escribirlo. */}
                <div style={{ textAlign: 'center', marginBottom: 18 }}>
                  <div className="pay-field-label">Paga exactamente</div>
                  <div className="display" style={{ fontSize: 'clamp(40px, 11vw, 56px)', lineHeight: 1.05, margin: '4px 0 10px' }}>{formatCOP(pedido.total)}</div>
                  <button className={`pay-copy ${copiado === 'monto' ? 'done' : ''}`} onClick={() => copiar(String(pedido.total), 'monto')}>
                    {copiado === 'monto' ? '✓ Valor copiado' : 'Copiar valor'}
                  </button>
                </div>

                {/* CELULAR: lo más fácil es copiar la llave y pegarla en la app (el QR no se puede escanear desde la misma pantalla). */}
                <div className="solo-celular">
                  <div className="pay-field" style={{ marginBottom: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="pay-field-label">Llave Bre-B · {instrucciones.keyType}</div>
                      <div className="pay-field-value">{instrucciones.brebKey}</div>
                    </div>
                    <button className={`pay-copy ${copiado === 'llave' ? 'done' : ''}`} onClick={() => copiar(instrucciones.brebKey, 'llave')}>
                      {copiado === 'llave' ? '✓ Copiada' : 'Copiar llave'}
                    </button>
                  </div>
                  <ol style={{ margin: '0 0 16px', paddingLeft: 22, listStyle: 'decimal', lineHeight: 1.65, fontSize: 14, color: 'var(--fg-dim)' }}>
                    <li>Toca <b>Copiar llave</b>.</li>
                    <li>Abre tu app (Nequi, Bancolombia, Daviplata o tu banco) y elige <b>Enviar plata</b> o <b>Transferir</b> con <b>Bre-B</b>.</li>
                    <li>Pega la llave y escribe <b>{formatCOP(pedido.total)}</b>. Verás el nombre «{instrucciones.holder}».</li>
                    <li>Confirma el pago y vuelve aquí a pulsar «Ya hice el pago».</li>
                  </ol>
                  <details style={{ marginBottom: 14, fontSize: 13, color: 'var(--fg-dim)' }}>
                    <summary style={{ cursor: 'pointer' }}>¿Prefieres pagar con QR?</summary>
                    <div style={{ marginTop: 12 }}>
                      <div className="pay-qr" style={{ background: '#fff', borderRadius: 16, padding: 10, width: 'min(280px, 100%)', margin: '0 auto 12px', boxShadow: '0 2px 14px rgba(0,0,0,0.12)' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={instrucciones.qrUrl} alt="Código QR para pagar con Bre-B" width={260} height={260} loading="lazy" style={{ display: 'block', width: '100%', height: 'auto' }} />
                      </div>
                      <p style={{ marginBottom: 10 }}>Guárdalo en tu galería y súbelo desde tu app: <b>Pagar con QR</b> → «desde la galería» o «subir imagen».</p>
                      <a className="btn btn-ghost btn-sm" href={`${instrucciones.qrUrl}?descargar=1`} download="qr-pago-verde-suculento.png">Guardar el QR en mi celular</a>
                    </div>
                  </details>
                </div>

                {/* COMPUTADOR: se escanea con el celular. */}
                <div className="solo-pc">
                  <div className="pay-qr" style={{ background: '#fff', borderRadius: 16, padding: 10, width: 'min(300px, 100%)', margin: '0 auto 14px', boxShadow: '0 2px 14px rgba(0,0,0,0.12)' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={instrucciones.qrUrl} alt="Código QR para pagar con Bre-B" width={280} height={280} style={{ display: 'block', width: '100%', height: 'auto' }} />
                  </div>
                  <ol style={{ margin: '0 0 18px', paddingLeft: 22, listStyle: 'decimal', lineHeight: 1.65, fontSize: 14, color: 'var(--fg-dim)' }}>
                    <li>Abre tu app: Nequi, Bancolombia, Daviplata o cualquier banco con Bre-B.</li>
                    <li>Elige <b>Pagar con QR</b> y escanea este código con la cámara de tu app.</li>
                    <li>Escribe el valor exacto: <b>{formatCOP(pedido.total)}</b>.</li>
                    <li>Confirma el pago y vuelve aquí a pulsar «Ya hice el pago».</li>
                  </ol>
                  <details style={{ marginBottom: 14, fontSize: 13, color: 'var(--fg-dim)' }}>
                    <summary style={{ cursor: 'pointer' }}>¿No puedes escanear? Paga con la llave</summary>
                    <div style={{ marginTop: 10 }}>
                      <div className="pay-field">
                        <div style={{ minWidth: 0 }}>
                          <div className="pay-field-label">Llave · {instrucciones.keyType}</div>
                          <div className="pay-field-value">{instrucciones.brebKey}</div>
                        </div>
                        <button className={`pay-copy ${copiado === 'llave' ? 'done' : ''}`} onClick={() => copiar(instrucciones.brebKey, 'llave')}>
                          {copiado === 'llave' ? '✓ Copiada' : 'Copiar'}
                        </button>
                      </div>
                      <p style={{ marginTop: 8 }}>En tu app verás el nombre <strong style={{ color: 'var(--fg)' }}>{instrucciones.holder}</strong> · {instrucciones.bank}. Escribe el mismo valor y la referencia de abajo.</p>
                    </div>
                  </details>
                </div>

                <div className="pay-field">
                  <div style={{ minWidth: 0 }}>
                    <div className="pay-field-label">Referencia: escríbela en la descripción si tu app te deja</div>
                    <div className="pay-field-value">{pedido.paymentReference}</div>
                  </div>
                  <button className={`pay-copy ${copiado === 'ref' ? 'done' : ''}`} onClick={() => copiar(pedido.paymentReference, 'ref')}>
                    {copiado === 'ref' ? '✓ Copiada' : 'Copiar'}
                  </button>
                </div>
                <div style={{ marginTop: 14 }}>
                  <span className="mono" style={{ fontSize: 11.5, color: 'var(--fg-mute)' }}>
                    Tienes hasta el {fecha(pedido.expiresAt)} para completar el pago.
                  </span>
                </div>
              </>
            ) : (
              <>
            <div className="pay-field">
              <div style={{ minWidth: 0 }}>
                <div className="pay-field-label">Llave del vivero · {instrucciones.keyType}</div>
                <div className="pay-field-value">{instrucciones.brebKey}</div>
              </div>
              <button
                className={`pay-copy ${copiado === 'llave' ? 'done' : ''}`}
                onClick={() => copiar(instrucciones.brebKey, 'llave')}
              >
                {copiado === 'llave' ? '✓ Copiada' : 'Copiar'}
              </button>
            </div>

            <div className="pay-field">
              <div style={{ minWidth: 0 }}>
                <div className="pay-field-label">Valor exacto</div>
                <div className="pay-field-value">{formatCOP(pedido.total)}</div>
              </div>
              <button
                className={`pay-copy ${copiado === 'monto' ? 'done' : ''}`}
                onClick={() => copiar(String(pedido.total), 'monto')}
              >
                {copiado === 'monto' ? '✓ Copiado' : 'Copiar'}
              </button>
            </div>

            <div className="pay-field">
              <div style={{ minWidth: 0 }}>
                <div className="pay-field-label">Referencia — escríbela en la descripción</div>
                <div className="pay-field-value">{pedido.paymentReference}</div>
              </div>
              <button
                className={`pay-copy ${copiado === 'ref' ? 'done' : ''}`}
                onClick={() => copiar(pedido.paymentReference, 'ref')}
              >
                {copiado === 'ref' ? '✓ Copiada' : 'Copiar'}
              </button>
            </div>

            <div style={{ marginTop: 18, fontSize: 13, color: 'var(--fg-dim)', lineHeight: 1.6 }}>
              A nombre de <strong style={{ color: 'var(--fg)' }}>{instrucciones.holder}</strong> · {instrucciones.bank}
              {instrucciones.nequi && (
                <>
                  <br />
                  ¿Tu banco aún no tiene Bre-B? También puedes transferir a Nequi{' '}
                  <strong style={{ color: 'var(--fg)' }}>{instrucciones.nequi}</strong> con la misma referencia.
                </>
              )}
              <br />
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--fg-mute)' }}>
                Tienes hasta el {fecha(pedido.expiresAt)} para completar el pago.
              </span>
            </div>

              </>
            )}

            {esperandoPago && requiereVerificacionManual && (
              <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
                <button className="btn btn-primary" onClick={declararPago} disabled={declarando} style={{ width: '100%', justifyContent: 'center' }}>
                  {declarando ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="spinner-sm" /> Registrando…
                    </span>
                  ) : (
                    'Ya hice la transferencia'
                  )}
                </button>
                <p style={{ fontSize: 12, color: 'var(--fg-mute)', marginTop: 12, lineHeight: 1.55 }}>
                  Esto nos avisa para que revisemos. La confirmación llega cuando el abono aparece en la cuenta,
                  normalmente en menos de una hora en horario hábil.
                </p>
              </div>
            )}

            {enRevision && (
              <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border)', display: 'flex', gap: 10, alignItems: 'center' }}>
                <span className="spinner-sm" />
                <span style={{ fontSize: 13, color: 'var(--fg-dim)' }}>
                  Revisando el abono. Esta página se actualiza sola.
                </span>
              </div>
            )}
          </div>
        )}

        {pedido.guiaEnCambio && (
          <div className="pay-panel" style={{ marginBottom: 32 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>Envío</div>
            <p style={{ fontSize: 14, lineHeight: 1.6 }}>Estamos actualizando la guía de tu envío. En cuanto quede lista la verás aquí.</p>
          </div>
        )}

        {/* --- envío / recogida --- */}
        {pedido.trackingNumber && (
          <div className="pay-panel" style={{ marginBottom: 32 }}>
            <div className="eyebrow" style={{ marginBottom: 18 }}>{esRecogerEnTienda ? 'Recoger en tienda' : 'Envío'}</div>

            {esRecogerEnTienda ? (
              <div className="pay-field">
                <div style={{ minWidth: 0 }}>
                  <div className="pay-field-label">Dirección</div>
                  <div className="pay-field-value">
                    {DIRECCION_RECOGIDA.direccion}, {DIRECCION_RECOGIDA.ciudad}, {DIRECCION_RECOGIDA.departamento}
                  </div>
                </div>
              </div>
            ) : (
              <div className="pay-field">
                <div style={{ minWidth: 0 }}>
                  <div className="pay-field-label">Guía · {pedido.carrier}</div>
                  <div className="pay-field-value">{pedido.trackingNumber}</div>
                </div>
                <button
                  className={`pay-copy ${copiado === 'guia' ? 'done' : ''}`}
                  onClick={() => copiar(pedido.trackingNumber!, 'guia')}
                >
                  {copiado === 'guia' ? '✓ Copiada' : 'Copiar'}
                </button>
              </div>
            )}

            {pedido.tracking.length > 0 && (
              <div style={{ marginTop: 24 }}>
                {[...pedido.tracking]
                  .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                  .map((evento, i) => (
                    <div key={i} className="timeline-item" data-done={i === 0 ? 'true' : 'false'}>
                      <span className="timeline-dot" aria-hidden />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>{evento.description}</div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)', marginTop: 3 }}>
                          {fecha(evento.occurredAt)}
                          {evento.location && ` · ${evento.location}`}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* --- resumen --- */}
        <div className="pay-panel">
          <div className="eyebrow" style={{ marginBottom: 18 }}>Resumen</div>

          {pedido.lines.map((linea, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12, minWidth: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, lineHeight: 1.4 }}>{linea.name}</div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', marginTop: 2 }}>
                  ×{linea.qty}
                  {linea.size && ` · ${linea.size}`}
                </div>
              </div>
              <div className="mono" style={{ fontSize: 13.5, flexShrink: 0 }}>
                {formatCOP(linea.unitPrice * linea.qty)}
              </div>
            </div>
          ))}
          {pedido.regalos?.map((r) => <div key={r} className="linea-regalo"><span>{r}</span><span>Regalo</span></div>)}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16, marginTop: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, marginBottom: 8 }}>
              <span style={{ color: 'var(--fg-dim)' }}>Subtotal</span>
              <span className="mono">{formatCOP(pedido.subtotal)}</span>
            </div>
            {!!pedido.couponDiscount && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, marginBottom: 8, color: 'var(--accent)' }}>
                <span>Cupón {pedido.couponCode}</span>
                <span className="mono">−{formatCOP(pedido.couponDiscount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, marginBottom: 16 }}>
              <span style={{ color: 'var(--fg-dim)', minWidth: 0 }}>
                {esRecogerEnTienda ? 'Recoger en tienda' : `Envío a ${pedido.destino}`}
                <span className="mono" style={{ display: 'block', fontSize: 11, color: 'var(--fg-mute)' }}>{pedido.etaLabel}</span>
              </span>
              <span className="mono" style={{ flexShrink: 0 }}>
                {pedido.envioPorConfirmar ? <span style={{ color: 'var(--accent)', fontSize: 12 }}>Se confirma por WhatsApp</span> : pedido.shippingCost === 0 ? <span style={{ color: 'var(--accent)' }}>Gratis</span> : formatCOP(pedido.shippingCost)}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
              <span className="display" style={{ fontSize: 22 }}>Total</span>
              <span className="display" style={{ fontSize: 28 }}>{formatCOP(pedido.total)}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 48 }}>
          <BotonCatalogo className="btn btn-primary">Seguir comprando <span className="btn-arrow">→</span></BotonCatalogo>
          <Link href="/diario" className="btn btn-ghost">Guías de cultivo</Link>
        </div>

        <p style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--fg-mute)', marginTop: 28, lineHeight: 1.6 }}>
          Guarda este enlace: aquí puedes volver a ver el estado de tu pedido en cualquier momento.
        </p>
      </div>
    </div>
  );
}
