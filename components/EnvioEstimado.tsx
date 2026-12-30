'use client';

import { useEffect, useState } from 'react';
import { formatCOP } from '@/data/catalog';
import { APOYO_ENVIO } from '@/lib/beneficios';
import { EVENTO_ZONA } from '@/hooks/useZonaCultivo';
import { EVENTO_DESTINO, cargarListas, guardarDestino, leerDestino, type Destino } from '@/lib/destino';

interface Opcion { cost: number; listCost?: number; etaLabel: string; costLabel?: string }
type Resultado = { clave: string; opcion: Opcion | null } | null;

const VIGENCIA_MS = 10 * 60_000;

/** La opción más barata con precio conocido; las respuestas se recuerdan unos minutos para no cotizar de más. */
async function cotizar(clave: string, cuerpo: unknown): Promise<Opcion | null> {
  try {
    const g = JSON.parse(sessionStorage.getItem(clave) ?? 'null') as { t: number; opcion: Opcion } | null;
    if (g && Date.now() - g.t < VIGENCIA_MS) return g.opcion;
  } catch { /* sin almacenamiento */ }
  const r = await fetch('/api/shipping/quote?ficha=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  if (!r.ok) throw new Error('cotizacion');
  const { quotes = [] } = (await r.json()) as { quotes?: Opcion[] };
  const opcion = quotes.filter((q) => !q.costLabel).sort((a, b) => a.cost - b.cost)[0] ?? null;
  if (opcion) { try { sessionStorage.setItem(clave, JSON.stringify({ t: Date.now(), opcion })); } catch { /* sin almacenamiento */ } }
  return opcion;
}

/** En la ficha del producto: cuánto cuesta el envío al municipio del cliente, antes de llegar al pago. */
export default function EnvioEstimado({ productId, color, size, qty }: { productId: string; color: string; size: string; qty: number }) {
  const [listas, setListas] = useState<Awaited<ReturnType<typeof cargarListas>> | null>(null);
  const [destino, setDestino] = useState<Destino | null>(null);
  const [eligiendo, setEligiendo] = useState(false);
  const [departamento, setDepartamento] = useState('');
  const [resultado, setResultado] = useState<Resultado>(null);

  useEffect(() => {
    let vivo = true;
    const leer = async () => {
      try {
        const [l, d] = await Promise.all([cargarListas(), leerDestino()]);
        if (!vivo) return;
        setListas(l);
        setDestino(d);
      } catch { /* sin las listas no se muestra el bloque */ }
    };
    void leer();
    const eventos = [EVENTO_ZONA, EVENTO_DESTINO, 'storage'];
    eventos.forEach((e) => window.addEventListener(e, leer));
    return () => { vivo = false; eventos.forEach((e) => window.removeEventListener(e, leer)); };
  }, []);

  const clave = destino ? `verde-envio:${destino.departamento}|${destino.ciudad}|${productId}|${color}|${size}|${qty}` : '';

  useEffect(() => {
    if (!destino || !clave) return;
    let vivo = true;
    // Se espera un momento: al cambiar la cantidad no se cotiza en cada toque.
    const espera = setTimeout(() => {
      cotizar(clave, { ...destino, lines: [{ productId, color, size, qty }] })
        .then((opcion) => { if (vivo) setResultado({ clave, opcion }); })
        .catch(() => { if (vivo) setResultado({ clave, opcion: null }); });
    }, 600);
    return () => { vivo = false; clearTimeout(espera); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  if (!listas) return <div className="envio-estimado" aria-hidden="true" />;

  if (!destino || eligiendo) {
    const dep = departamento || destino?.departamento || '';
    return (
      <div className="envio-estimado">
        <div className="envio-titulo">¿Cuánto cuesta el envío?</div>
        <div className="envio-campos">
          <select className="checkout-input" aria-label="Departamento de entrega" value={dep} onChange={(e) => setDepartamento(e.target.value)}>
            <option value="">Departamento</option>
            {listas.departamentos.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select
            className="checkout-input"
            aria-label="Municipio de entrega"
            value=""
            disabled={!dep}
            onChange={(e) => {
              if (!e.target.value) return;
              setEligiendo(false);
              guardarDestino({ departamento: dep, ciudad: e.target.value });
              setDestino({ departamento: dep, ciudad: e.target.value });
            }}
          >
            <option value="">Municipio</option>
            {dep && listas.ciudades(dep).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
    );
  }

  const listo = resultado?.clave === clave ? resultado : null;
  return (
    <div className="envio-estimado" role="status">
      <div className="envio-linea">
        <span>
          {!listo && <>Calculando envío a {destino.ciudad}…</>}
          {listo?.opcion && (
            <>
              Envío a {destino.ciudad} {listo.opcion.cost === 0 ? '' : 'desde '}<strong>{listo.opcion.cost === 0 ? 'Gratis' : formatCOP(listo.opcion.cost)}</strong>
              <small>{listo.opcion.etaLabel} · o recoge gratis en tienda</small>
              {APOYO_ENVIO.activo && (
                <small className="envio-apoyo">
                  {(listo.opcion.listCost ?? 0) > listo.opcion.cost
                    ? `Vale ${formatCOP(listo.opcion.listCost!)}: el vivero paga ${listo.opcion.cost === 0 ? 'todo' : 'una parte'}`
                    : `En compras desde ${formatCOP(APOYO_ENVIO.desde)} pagamos la mitad`}
                </small>
              )}
            </>
          )}
          {listo && !listo.opcion && <>Verás el valor del envío a {destino.ciudad} al finalizar la compra.</>}
        </span>
        <button type="button" onClick={() => { setDepartamento(''); setEligiendo(true); }}>Cambiar</button>
      </div>
    </div>
  );
}
