'use client';

/**
 * Bandeja de pedidos del panel.
 *
 * Cada pedido dice de un vistazo en qué paso va y qué hay que hacer. La lista se
 * refresca sola mientras la pestaña está a la vista (pedidos nuevos y avances de
 * la transportadora aparecen sin tocar nada).
 *
 * La autenticación no vive acá: el layout de `app/admin/(protegido)/` exige
 * sesión, y cada fetch manda la cookie httpOnly sola. Si la sesión expira a
 * mitad de uso, la API responde 401 y se vuelve a /admin/login.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatCOP } from '@/data/catalog';
import { toast } from '@/components/admin/toast';
import { TRANSPORTADORAS_GUIA, esTransportadoraRetirada } from '@/lib/shipping/constants';
import { type Orden, type Pedido, FILTROS, ORDENES, delFiltro, ordenar, pasos, situacion, hace } from './estado';

const CADA_MS = 20_000;
const LLAVE_OPERADOR = 'verde-admin-operador';

interface Sistema {
  almacenamiento: { apto: boolean; motivo?: string };
}

export default function AdminOrders() {
  const router = useRouter();
  const [filtro, setFiltro] = useState('todos');
  const [buscar, setBuscar] = useState('');
  const [orden, setOrden] = useState<Orden>('nuevos');
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [sistema, setSistema] = useState<Sistema | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [operador, setOperador] = useState('');
  const [leidoEn, setLeidoEn] = useState<number | null>(null);
  const [cargando, setCargando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [nuevos, setNuevos] = useState<string[]>([]);
  const vistos = useRef<Map<string, string> | null>(null);
  const enVuelo = useRef(false);

  const cargar = useCallback(async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setCargando(true);
    try {
      const respuesta = await fetch('/api/admin/orders', { cache: 'no-store' });
      if (respuesta.status === 401) {
        router.push('/admin/login?next=/admin/pedidos');
        return;
      }
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error ?? 'No se pudo cargar.');
      const lista: Pedido[] = datos.orders ?? [];

      // Avisar solo lo que cambió desde la lectura anterior (nunca en la primera).
      const antes = vistos.current;
      if (antes) {
        const llegados = lista.filter((p) => !antes.has(p.id) && !p.esPrueba);
        if (llegados.length) {
          setNuevos((n) => [...n, ...llegados.map((p) => p.id)]);
          toast(llegados.length === 1 ? `Pedido nuevo: ${llegados[0].reference} · ${formatCOP(llegados[0].total)}` : `${llegados.length} pedidos nuevos`);
        }
        for (const p of lista) {
          const previo = antes.get(p.id);
          if (previo !== undefined && previo !== p.statusLabel && !p.esPrueba) toast(`${p.reference}: ${p.statusLabel}`);
        }
      }
      vistos.current = new Map(lista.map((p) => [p.id, p.statusLabel]));

      setPedidos(lista);
      setSistema(datos.sistema ?? null);
      setLeidoEn(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar.');
    } finally {
      enVuelo.current = false;
      setCargando(false);
    }
  }, [router]);

  useEffect(() => {
    setOperador(localStorage.getItem(LLAVE_OPERADOR) ?? '');
    cargar();
    const visible = () => document.visibilityState === 'visible';
    const refresco = setInterval(() => { if (visible()) cargar(); }, CADA_MS);
    const reloj = setInterval(() => setAhora(Date.now()), 5_000);
    const alVolver = () => { if (visible()) cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(refresco);
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  const accionar = async (pedido: Pedido, accion: string, extra: Record<string, unknown> = {}, listo?: string): Promise<boolean> => {
    setOcupado(pedido.id);
    try {
      const respuesta = await fetch(`/api/admin/orders/${pedido.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, quien: operador || 'operador', ...extra }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error ?? 'No se pudo aplicar la acción.');
      // Lo que hizo el propio operador no se anuncia como novedad.
      if (datos.statusLabel) vistos.current?.set(pedido.id, datos.statusLabel);
      if (listo) toast(listo);
      await cargar();
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Error al aplicar la acción.', 'bad');
      return false;
    } finally {
      setOcupado(null);
    }
  };

  const lista = pedidos ?? [];
  const termino = buscar.trim().toLowerCase();
  const encontrados = ordenar(termino
    ? lista.filter((p) => [p.reference, p.cliente, p.telefono, p.email, p.destino, p.envio?.trackingNumber, p.orderNumber && `#${p.orderNumber}`].some((v) => String(v ?? '').toLowerCase().includes(termino)))
    : delFiltro(lista, filtro), orden);

  return (
    <div className="ped">
      <div className="adm-pagehead">
        <div>
          <h1 className="adm-title">Pedidos</h1>
          <p className="ped-vivo" data-error={error ? 'true' : 'false'}>
            <span className="ped-punto" aria-hidden />
            {error ? `Sin actualizar: ${error}` : leidoEn ? `En vivo · actualizado ${hace(new Date(leidoEn).toISOString(), ahora)}` : 'Cargando…'}
          </p>
        </div>
        <button className="adm-btn line sm" onClick={() => cargar()} disabled={cargando}>{cargando ? 'Actualizando…' : 'Actualizar ahora'}</button>
      </div>

      {sistema && !sistema.almacenamiento.apto && (
        <div className="admin-alerta" role="alert">
          <strong style={{ display: 'block', marginBottom: 6 }}>El checkout está rechazando pedidos</strong>
          {sistema.almacenamiento.motivo}
        </div>
      )}

      <div className="ped-barra">
        <div className="adm-chips" role="tablist" aria-label="Estado de los pedidos">
          {FILTROS.map((f) => {
            const n = delFiltro(lista, f.id).length;
            return (
              <button key={f.id} role="tab" aria-selected={!termino && filtro === f.id} className={`adm-chip ${!termino && filtro === f.id ? 'on' : ''}`} data-urge={f.urge && n > 0 ? 'true' : undefined} onClick={() => { setFiltro(f.id); setBuscar(''); }}>
                {f.label} <b>{n}</b>
              </button>
            );
          })}
        </div>
        <input className="adm-input ped-buscar" type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre, referencia o guía" aria-label="Buscar pedidos" />
        <select className="adm-select ped-orden" value={orden} onChange={(e) => setOrden(e.target.value as Orden)} aria-label="Ordenar pedidos">
          {ORDENES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>

      {pedidos && encontrados.length === 0 && (
        <div className="adm-card adm-empty">{termino ? 'Ningún pedido coincide con la búsqueda.' : lista.length === 0 ? 'Todavía no hay pedidos.' : 'No hay pedidos en esta pestaña.'}</div>
      )}

      <div className="adm-grid">
        {encontrados.map((pedido) => (
          <Tarjeta
            key={pedido.id}
            pedido={pedido}
            ahora={ahora}
            nuevo={nuevos.includes(pedido.id)}
            abierto={abierto === pedido.id}
            trabajando={ocupado === pedido.id}
            alternar={() => { setAbierto(abierto === pedido.id ? null : pedido.id); setNuevos((n) => n.filter((i) => i !== pedido.id)); }}
            accionar={accionar}
          />
        ))}
      </div>

      <label className="ped-operador">
        <span>Tu nombre (queda en la bitácora de cada pedido)</span>
        <input className="adm-input" value={operador} onChange={(e) => { setOperador(e.target.value); localStorage.setItem(LLAVE_OPERADOR, e.target.value); }} placeholder="Quién está atendiendo" />
      </label>
    </div>
  );
}

type Accionar = (pedido: Pedido, accion: string, extra?: Record<string, unknown>, listo?: string) => Promise<boolean>;

function Tarjeta({ pedido, ahora, nuevo, abierto, trabajando, alternar, accionar }: {
  pedido: Pedido; ahora: number; nuevo: boolean; abierto: boolean; trabajando: boolean; alternar: () => void; accionar: Accionar;
}) {
  const s = situacion(pedido, ahora);
  const avance = pasos(pedido);
  return (
    <article className="adm-card ped-card" data-tono={s.tono} data-nuevo={nuevo ? 'true' : undefined}>
      <button className="ped-cabeza" onClick={alternar} aria-expanded={abierto}>
        <span className="ped-linea">
          {pedido.orderNumber != null && <b className="ped-num">#{pedido.orderNumber}</b>}
          <span className="ped-ref">{pedido.reference}</span>
          <span className={`adm-badge ${s.tono}`}>{pedido.statusLabel}</span>
          {nuevo && <span className="adm-badge info">Nuevo</span>}
          {pedido.esPrueba && <span className="adm-badge warn">Prueba</span>}
          <b className="ped-total adm-money">{formatCOP(pedido.total)}</b>
        </span>
        <span className="ped-quien">{pedido.cliente} · {pedido.destino} · {fechaHora(pedido.createdAt)} ({hace(pedido.createdAt, ahora)})</span>
        {avance && (
          <span className="ped-pasos" aria-label={`Avance: ${avance.etiquetas[avance.actual] ?? 'Entregado'}`}>
            {avance.etiquetas.map((e, i) => (
              <span key={e} data-hecho={i < avance.actual ? 'true' : undefined} data-actual={i === avance.actual ? 'true' : undefined}>{e}</span>
            ))}
          </span>
        )}
        <span className="ped-sigue"><b>{s.titulo}</b> {s.detalle}</span>
      </button>

      {abierto && <Detalle pedido={pedido} ahora={ahora} trabajando={trabajando} accionar={accionar} />}
    </article>
  );
}

function Detalle({ pedido, ahora, trabajando, accionar }: { pedido: Pedido; ahora: number; trabajando: boolean; accionar: Accionar }) {
  const [formulario, setFormulario] = useState<'guia' | 'recogida' | 'estado' | 'novedad' | 'cierre' | null>(null);
  const [todaLaBitacora, setTodaLaBitacora] = useState(false);
  const envio = pedido.envio;
  const deTransportadora = !pedido.esRecogerEnTienda && envio?.proveedor !== 'local';
  const sePuedeCambiarGuia = pedido.pagoEstado === 'approved' && deTransportadora && envio?.status !== 'delivered';
  const retirada = !pedido.esRecogerEnTienda && esTransportadoraRetirada(pedido.envioElegido);
  const sePuedeCerrar = !pedido.esRecogerEnTienda && (!envio || Boolean(envio.anulada));
  const telefono = pedido.telefono.replace(/\D/g, '');
  const bitacora = [...pedido.timeline].reverse();

  const copiar = (texto: string) => navigator.clipboard?.writeText(texto).then(() => toast('Copiado'), () => toast('No se pudo copiar', 'bad'));

  return (
    <div className="ped-detalle">
      {pedido.alerta && (
        <div className="admin-alerta" role="alert">
          <b>Requiere revisión:</b> {pedido.alerta}
          <div style={{ marginTop: 10 }}>
            <button className="adm-btn sm" disabled={trabajando} onClick={() => accionar(pedido, 'resolver-alerta')}>Ya lo revisé</button>
          </div>
        </div>
      )}

      {pedido.metodo === 'COD' && pedido.pagoEstado === 'approved' && !envio && (
        <div className="adm-alert">
          <div><b>Contra entrega por confirmar.</b> Escríbele al cliente para confirmar el pedido y la dirección; cobrarás {formatCOP(pedido.total)} en efectivo al entregar. Cuando confirme, pulsa «Confirmado: generar guía».</div>
        </div>
      )}

      {/* ---------- acciones del paso actual ---------- */}
      <div className="adm-row">
        {(pedido.pagoEstado === 'in_review' || pedido.pagoEstado === 'pending') && (
          <button
            className="adm-btn"
            disabled={trabajando}
            onClick={() => {
              if (confirm(`¿Confirmas que viste el abono de ${formatCOP(pedido.total)} con la referencia ${pedido.pagoReferencia} REFLEJADO EN LA CUENTA?\n\nUn comprobante enviado por el cliente no es suficiente.${pedido.esRecogerEnTienda ? '' : retirada ? ` ${pedido.envioElegido} ya no se usa: el pago queda aprobado SIN guía y tú eliges con quién enviarlo.` : ` Al aceptar se genera el envío con ${pedido.envioElegido}, lo que eligió el cliente. Si lo vas a enviar por otro lado, cancela y usa «Cerrar a mano».`}`)) {
                accionar(pedido, 'aprobar', { confirmoAbono: true }, 'Pago aprobado');
              }
            }}
          >
            {trabajando ? 'Procesando…' : retirada ? 'Aprobar pago (sin guía)' : 'Aprobar pago y despachar'}
          </button>
        )}
        {pedido.pagoEstado === 'approved' && !envio && !retirada && (
          <button className="adm-btn" disabled={trabajando} onClick={() => accionar(pedido, 'reintentar-guia')}>
            {pedido.esRecogerEnTienda ? 'Marcar listo para recoger' : pedido.metodo === 'COD' ? 'Confirmado: generar guía' : 'Generar guía'}
          </button>
        )}
        {sePuedeCerrar && (
          <button className="adm-btn ghost" disabled={trabajando} onClick={() => setFormulario(formulario === 'cierre' ? null : 'cierre')}>Cerrar a mano</button>
        )}
        {envio?.labelUrl && !envio.anulada && (
          <a className="adm-btn" href={envio.labelUrl} target="_blank" rel="noopener noreferrer">Imprimir guía (PDF)</a>
        )}
        {envio?.puedeModificar && !envio.pickup && (
          <button className="adm-btn ghost" disabled={trabajando} onClick={() => setFormulario(formulario === 'recogida' ? null : 'recogida')}>Agendar recogida</button>
        )}
        {pedido.esRecogerEnTienda && envio && envio.statusLabel !== 'Recogido' && (
          <button className="adm-btn" disabled={trabajando} onClick={() => accionar(pedido, 'marcar-recogido')}>Marcar recogido</button>
        )}
        {envio?.codAmount && !envio.codSettledAt && (
          <button className="adm-btn ghost" disabled={trabajando} onClick={() => accionar(pedido, 'conciliar')}>Marcar recaudo girado</button>
        )}
        {sePuedeCambiarGuia && (
          <button className={`adm-btn ${envio?.anulada ? '' : 'line'}`} disabled={trabajando} onClick={() => setFormulario(formulario === 'guia' ? null : 'guia')}>
            {envio ? 'Cambiar guía' : 'Registrar guía hecha en Envía'}
          </button>
        )}
        {pedido.pagoEstado === 'approved' && pedido.status !== 'cancelled' && pedido.status !== 'expired' && (
          <button className="adm-btn line" disabled={trabajando} onClick={() => setFormulario(formulario === 'estado' ? null : 'estado')}>Mover paso a mano</button>
        )}
        <button className="adm-btn line" disabled={trabajando} onClick={() => setFormulario(formulario === 'novedad' ? null : 'novedad')}>Anotar novedad</button>
        {telefono && (
          <a className="adm-btn line" href={`https://wa.me/${telefono.length === 10 ? '57' + telefono : telefono}`} target="_blank" rel="noreferrer">WhatsApp al cliente</a>
        )}
      </div>

      {formulario === 'recogida' && envio && <FormRecogida carrier={envio.carrier} trabajando={trabajando} cancelar={() => setFormulario(null)} enviar={async (fecha) => { if (await accionar(pedido, 'agendar-recogida', { fecha, desde: 9, hasta: 17, confirmo: true }, 'Recogida agendada')) setFormulario(null); }} />}
      {formulario === 'estado' && <FormEstado pedido={pedido} trabajando={trabajando} cancelar={() => setFormulario(null)} enviar={async (datos) => { if (await accionar(pedido, 'mover-estado', datos, 'Paso actualizado')) setFormulario(null); }} />}
      {formulario === 'novedad' && <FormNovedad trabajando={trabajando} cancelar={() => setFormulario(null)} enviar={async (datos) => { if (await accionar(pedido, 'registrar-novedad', datos, 'Novedad anotada')) setFormulario(null); }} />}
      {formulario === 'cierre' && <FormCierre pedido={pedido} trabajando={trabajando} cancelar={() => setFormulario(null)} enviar={async (datos) => { if (await accionar(pedido, 'cerrar-manual', { ...datos, confirmoAbono: true }, 'Pedido cerrado a mano')) setFormulario(null); }} />}
      {formulario === 'guia' && <FormGuia pedido={pedido} trabajando={trabajando} cancelar={() => setFormulario(null)} enviar={async (datos) => { if (await accionar(pedido, 'cambiar-guia', datos, 'Guía registrada')) setFormulario(null); }} />}

      <div className="ped-columnas">
        {envio && (
          <section>
            <h3>Envío</h3>
            {deTransportadora ? (
              <>
                <p className="ped-guia">
                  <span className={envio.anulada ? 'adm-strike' : undefined}>{envio.trackingNumber}</span> · {envio.carrier}
                  {!envio.anulada && <button className="adm-link" onClick={() => copiar(envio.trackingNumber)}>Copiar</button>}
                </p>
                <p>{envio.statusLabel}{envio.ultimo && !envio.ultimo.description.startsWith('Guía generada') ? ` — ${envio.ultimo.description}` : ''}</p>
                <p className="adm-hint">
                  {envio.consultadaAt ? `Consultado a la transportadora ${hace(envio.consultadaAt, ahora)}.` : 'Aún no se ha consultado a la transportadora.'}{' '}
                  {envio.status !== 'delivered' && !envio.anulada && envio.proveedor !== 'manual' && <button className="adm-link" disabled={trabajando} onClick={() => accionar(pedido, 'actualizar-envio', {}, 'Estado consultado')}>Consultar ahora</button>}
                </p>
                {envio.pickup && (
                  <p>Recogida <b>{envio.pickup.number}</b>{envio.pickup.date ? ` · ${envio.pickup.date} · ${envio.pickup.timeFrom}–${envio.pickup.timeTo}` : ''}</p>
                )}
              </>
            ) : (
              <p>{envio.carrier} · {envio.statusLabel}</p>
            )}
            {envio.manual && (
              <p className="adm-hint">
                Movido a mano por {envio.manual.por} ({fechaHora(envio.manual.at)}): {envio.proveedor === 'manual' ? 'este envío no se consulta solo.' : 'el seguimiento automático está en pausa.'}{' '}
                {envio.proveedor !== 'manual' && <button className="adm-link" disabled={trabajando} onClick={() => accionar(pedido, 'volver-automatico', {}, 'Seguimiento automático reactivado')}>Volver al automático</button>}
              </p>
            )}
            {envio.actualCost != null && (
              <p className="adm-hint">Al cliente se le cobró {formatCOP(envio.cost ?? 0)} de envío{pedido.apoyoEnvio > 0 ? `, el vivero puso ${formatCOP(pedido.apoyoEnvio)}` : ''} y la transportadora cobró {formatCOP(envio.actualCost)}.</p>
            )}
            {envio.puedeModificar && (
              <button
                className="adm-link ped-peligro"
                disabled={trabajando}
                onClick={() => {
                  if (confirm(`¿Anular la guía ${envio.trackingNumber} de ${envio.carrier}? Solo se puede si la transportadora aún no recogió el paquete. Después podrás generar una guía nueva.`)) accionar(pedido, 'anular-guia', { confirmo: true }, 'Guía anulada');
                }}
              >
                Anular guía
              </button>
            )}
          </section>
        )}
        <section>
          <h3>Entregar a</h3>
          <p>{pedido.cliente}</p>
          <p>{pedido.direccion} — {pedido.destino}</p>
          <p>{pedido.telefono} · {pedido.email}</p>
        </section>
        <section>
          <h3>Productos</h3>
          {pedido.lineas.map((l, i) => (
            <p key={i} className="ped-producto"><span>{l.name} ×{l.qty}</span><span className="adm-money">{formatCOP(l.unitPrice * l.qty)}</span></p>
          ))}
          {pedido.regalos.map((r) => <p key={r} className="ped-producto"><b>Empacar regalo: {r}</b><span>$0</span></p>)}
          <p className="ped-producto"><span>Envío{pedido.esRecogerEnTienda ? '' : ` · eligió ${pedido.envioElegido}`}</span><span className="adm-money">{formatCOP(pedido.shippingCost)}</span></p>
          {pedido.apoyoEnvio > 0 && <p className="adm-hint">El envío completo vale {formatCOP(pedido.shippingCost + pedido.apoyoEnvio)}: el vivero pone {formatCOP(pedido.apoyoEnvio)}.</p>}
        </section>
        <section>
          <h3>Pago</h3>
          <p>{pedido.metodo} · {pedido.pagoEstado}</p>
          <p className="adm-hint">Referencia {pedido.pagoReferencia}</p>
          {pedido.declaradoEn && <p className="adm-hint">El cliente avisó: {fechaHora(pedido.declaradoEn)}</p>}
          {pedido.verificadoPor && <p className="adm-hint">Verificado por {pedido.verificadoPor}</p>}
        </section>
      </div>

      {bitacora.length > 0 && (
        <section className="ped-bitacora">
          <h3>Historia del pedido</h3>
          {(todaLaBitacora ? bitacora : bitacora.slice(0, 4)).map((e, i) => (
            <p key={i}><span className="adm-hint">{fechaHora(e.at)}</span> {e.message}</p>
          ))}
          {bitacora.length > 4 && <button className="adm-link" onClick={() => setTodaLaBitacora(!todaLaBitacora)}>{todaLaBitacora ? 'Ver menos' : `Ver todo (${bitacora.length})`}</button>}
        </section>
      )}

      <div className="adm-row ped-otros">
        <a className="adm-link" href={`/pedido/${pedido.reference}`} target="_blank" rel="noreferrer">Ver como el cliente</a>
        {pedido.pagoEstado !== 'approved' && (
          <>
            <button className="adm-link" disabled={trabajando} onClick={() => accionar(pedido, 'reintentar-pago')}>Nueva referencia de pago</button>
            <button className="adm-link ped-peligro" disabled={trabajando} onClick={() => { const motivo = prompt('Motivo del rechazo:'); if (motivo) accionar(pedido, 'rechazar', { motivo }); }}>Rechazar</button>
          </>
        )}
        <button className="adm-link" disabled={trabajando} onClick={() => accionar(pedido, pedido.esPrueba ? 'quitar-prueba' : 'marcar-prueba')}>{pedido.esPrueba ? 'No es prueba' : 'Marcar como prueba'}</button>
        {pedido.esPrueba && (
          <button
            className="adm-link ped-peligro"
            disabled={trabajando}
            onClick={() => {
              const guia = envio?.puedeModificar ? `\n\nOJO: tiene la guía ${envio.trackingNumber} sin recoger. Anúlala antes para que no la cobren.` : '';
              const pago = pedido.pagoEstado === 'approved' ? '\n\nFigura como PAGADO: elimínalo solo si ese dinero no es de un cliente.' : '';
              if (confirm(`¿Eliminar el pedido de prueba ${pedido.reference} (${formatCOP(pedido.total)})?${pago}${guia}\n\nDeja de aparecer en el panel y para el cliente.`)) accionar(pedido, 'eliminar', { confirmo: true });
            }}
          >
            Eliminar
          </button>
        )}
      </div>
    </div>
  );
}

function fechaHora(iso: string) {
  return new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

const PASOS_A_MANO: Array<[string, string]> = [
  ['picked_up', 'Recogido por la transportadora'],
  ['in_transit', 'En camino'],
  ['out_for_delivery', 'En reparto'],
  ['delivered', 'Entregado'],
  ['incident', 'Con novedad'],
  ['returned', 'Devuelto'],
];

function FormEstado({ pedido, trabajando, cancelar, enviar }: { pedido: Pedido; trabajando: boolean; cancelar: () => void; enviar: (datos: Record<string, unknown>) => void }) {
  const [estado, setEstado] = useState('delivered');
  const [nota, setNota] = useState('');
  const obligatoria = estado === 'incident' || estado === 'returned';
  return (
    <form className="ped-form" onSubmit={(e) => { e.preventDefault(); enviar({ estado, nota }); }}>
      <p><b>Mover el pedido a mano (opcional)</b></p>
      <p className="adm-hint">
        Úsalo si algo se entregó o pasó y el sistema no lo reflejó. Queda en la historia del pedido con tu nombre, el cliente lo ve en su seguimiento y la consulta automática de este envío se pausa para que no deshaga lo que anotes (la puedes reactivar).
        {pedido.envio ? '' : ' Este pedido aún no tiene envío: se crea uno «a mano».'}
      </p>
      <div className="ped-campos">
        <label className="adm-field"><span className="adm-label">Marcar como</span>
          <select className="adm-select" value={estado} onChange={(e) => setEstado(e.target.value)}>
            {PASOS_A_MANO.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
          </select>
        </label>
        <label className="adm-field" style={{ gridColumn: '1 / -1' }}><span className="adm-label">Nota {obligatoria ? '(obligatoria)' : '(opcional)'}</span>
          <textarea className="adm-input" rows={3} maxLength={400} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: Lo recibió la vecina; la transportadora no actualizó el sistema." required={obligatoria} />
        </label>
      </div>
      <div className="adm-row">
        <button className="adm-btn" type="submit" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Guardar paso'}</button>
        <button className="adm-btn line" type="button" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}

const ENVIOS_POR_FUERA = ['Inter Rapidísimo', 'Servientrega', 'TCC', 'Mensajero / InDrive', 'Otra'];

function FormCierre({ pedido, trabajando, cancelar, enviar }: { pedido: Pedido; trabajando: boolean; cancelar: () => void; enviar: (datos: Record<string, unknown>) => void }) {
  const [con, setCon] = useState(ENVIOS_POR_FUERA[0]);
  const [otra, setOtra] = useState('');
  const [guia, setGuia] = useState('');
  const [estado, setEstado] = useState('in_transit');
  const [nota, setNota] = useState('');
  const [pagado, setPagado] = useState(pedido.pagoEstado === 'approved');
  const [avisar, setAvisar] = useState(false);
  return (
    <form className="ped-form" onSubmit={(e) => { e.preventDefault(); enviar({ transportadora: con === 'Otra' ? otra : con, guia, estado, nota, avisarCliente: avisar }); }}>
      <p><b>Cerrar a mano: lo enviaste por fuera de la página</b></p>
      <p className="adm-hint">Deja el pedido pagado y despachado, y cuenta como venta. No compra ninguna guía ni gasta saldo de Envía.</p>
      <div className="ped-campos">
        <label className="adm-field"><span className="adm-label">¿Con quién lo enviaste?</span>
          <select className="adm-select" value={con} onChange={(e) => setCon(e.target.value)}>{ENVIOS_POR_FUERA.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        {con === 'Otra' && <label className="adm-field"><span className="adm-label">¿Cuál?</span><input className="adm-input" value={otra} onChange={(e) => setOtra(e.target.value)} required maxLength={40} /></label>}
        <label className="adm-field"><span className="adm-label">Número de guía (opcional)</span><input className="adm-input" value={guia} onChange={(e) => setGuia(e.target.value)} minLength={6} maxLength={40} autoComplete="off" /></label>
        <label className="adm-field"><span className="adm-label">¿En qué va?</span>
          <select className="adm-select" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="created">Por entregar a la transportadora</option>
            <option value="in_transit">En camino</option>
            <option value="delivered">Entregado</option>
          </select>
        </label>
        <label className="adm-field" style={{ gridColumn: '1 / -1' }}><span className="adm-label">Nota (opcional)</span>
          <input className="adm-input" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={400} placeholder="Ej: se acordó por WhatsApp" />
        </label>
      </div>
      {pedido.pagoEstado !== 'approved' && <label className="ped-check"><input type="checkbox" checked={pagado} onChange={(e) => setPagado(e.target.checked)} required /> Ya recibí el pago de este pedido ({formatCOP(pedido.total)} en la página)</label>}
      <label className="ped-check"><input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} /> Avisarle al cliente por correo (comprobante y guía)</label>
      <div className="adm-row">
        <button className="adm-btn" type="submit" disabled={trabajando || !pagado}>{trabajando ? 'Guardando…' : 'Cerrar pedido'}</button>
        <button className="adm-btn line" type="button" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function FormNovedad({ trabajando, cancelar, enviar }: { trabajando: boolean; cancelar: () => void; enviar: (datos: Record<string, unknown>) => void }) {
  const [nota, setNota] = useState('');
  const [alerta, setAlerta] = useState(false);
  return (
    <form className="ped-form" onSubmit={(e) => { e.preventDefault(); enviar({ nota, comoAlerta: alerta }); }}>
      <p><b>Anotar una novedad en este pedido</b></p>
      <p className="adm-hint">Queda escrita en la historia del pedido con tu nombre y la fecha. No cambia el estado ni avisa al cliente.</p>
      <label className="adm-field"><span className="adm-label">¿Qué pasó?</span>
        <textarea className="adm-input" rows={3} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: El cliente pidió cambiar la dirección por WhatsApp; llegó con una planta rota…" required />
      </label>
      <label className="ped-check"><input type="checkbox" checked={alerta} onChange={(e) => setAlerta(e.target.checked)} /> Dejarla en rojo como pendiente hasta que alguien la revise</label>
      <div className="adm-row">
        <button className="adm-btn" type="submit" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Anotar novedad'}</button>
        <button className="adm-btn line" type="button" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function FormRecogida({ carrier, trabajando, cancelar, enviar }: { carrier: string; trabajando: boolean; cancelar: () => void; enviar: (fecha: string) => void }) {
  const dia = (mas: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() + mas * 86_400_000));
  const [fecha, setFecha] = useState(dia(1));
  return (
    <form className="ped-form" onSubmit={(e) => { e.preventDefault(); enviar(fecha); }}>
      <p><b>Recogida a domicilio con {carrier}</b></p>
      <p className="adm-hint">Entre 9:00 a. m. y 5:00 p. m. Se pide una sola recogida para todos los paquetes pendientes de esta transportadora; si tiene tarifa, se descuenta del saldo de Envía.</p>
      <div className="adm-row">
        <input className="adm-input" type="date" value={fecha} min={dia(0)} max={dia(14)} onChange={(e) => setFecha(e.target.value)} required aria-label="Fecha de recogida" />
        <button className="adm-btn" type="submit" disabled={trabajando}>{trabajando ? 'Agendando…' : 'Agendar'}</button>
        <button className="adm-btn line" type="button" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function FormGuia({ pedido, trabajando, cancelar, enviar }: { pedido: Pedido; trabajando: boolean; cancelar: () => void; enviar: (datos: Record<string, unknown>) => void }) {
  const inicial = pedido.envio?.carrierCode ?? '';
  const [guia, setGuia] = useState('');
  const [transportadora, setTransportadora] = useState(inicial in TRANSPORTADORAS_GUIA ? inicial : 'interRapidisimo');
  const [recogida, setRecogida] = useState('');
  const [avisar, setAvisar] = useState(true);
  return (
    <form className="ped-form" onSubmit={(e) => { e.preventDefault(); enviar({ guia, transportadora, recogida, avisarCliente: avisar }); }}>
      <p><b>Registrar una guía hecha directamente en Envía</b></p>
      <p className="adm-hint">
        Úsalo si creaste la guía en la página de Envía. No compra ni anula nada: solo hace que este pedido muestre y siga el número correcto.
        {pedido.envio ? ` La guía ${pedido.envio.trackingNumber} queda en el historial.` : ''}
      </p>
      <div className="ped-campos">
        <label className="adm-field"><span className="adm-label">Número de guía</span><input className="adm-input" value={guia} onChange={(e) => setGuia(e.target.value)} required minLength={6} maxLength={40} inputMode="numeric" autoComplete="off" /></label>
        <label className="adm-field"><span className="adm-label">Transportadora</span>
          <select className="adm-select" value={transportadora} onChange={(e) => setTransportadora(e.target.value)}>
            {Object.entries(TRANSPORTADORAS_GUIA).map(([codigo, nombre]) => <option key={codigo} value={codigo}>{nombre}</option>)}
          </select>
        </label>
        <label className="adm-field"><span className="adm-label">No. de recogida (si ya la pediste)</span><input className="adm-input" value={recogida} onChange={(e) => setRecogida(e.target.value)} maxLength={40} autoComplete="off" /></label>
      </div>
      <label className="ped-check"><input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} /> Enviar al cliente un correo con el número nuevo</label>
      <div className="adm-row">
        <button className="adm-btn" type="submit" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Guardar guía'}</button>
        <button className="adm-btn line" type="button" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}
