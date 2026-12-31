'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatCOP } from '@/data/catalog';
import { useAgotado } from '@/hooks/useAgotados';
import { REGALOS, regalosDe } from '@/lib/beneficios';

const LLAVE = 'verde-regalos-abiertos';
const ORDINAL = ['', 'segundo ', 'tercer '];

/** Regalos cuya apertura ya se vio en esta visita: la caja se abre con fiesta una sola vez. */
const leerVistos = (): string[] => { try { return JSON.parse(sessionStorage.getItem(LLAVE) ?? '[]'); } catch { return []; } };
const guardarVistos = (v: string[]) => { try { sessionStorage.setItem(LLAVE, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

function useDisponibles() {
  // Cantidad fija de regalos: el orden de los hooks no cambia.
  const agotados = REGALOS.map((r) => useAgotado(r.productId)); // eslint-disable-line react-hooks/rules-of-hooks
  return REGALOS.filter((_, i) => !agotados[i]);
}

function Caja({ abierta }: { abierta: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="rs-caja" data-abierta={abierta ? 'true' : undefined} aria-hidden>
      <g className="rs-brote">
        <path d="M20 20V9" />
        <path className="rs-hoja" d="M20 13c-1-5-5-6-8-6 0 4 3 7 8 6Z" />
        <path className="rs-hoja" d="M20 11c1-5 5-7 8-7 0 5-3 8-8 7Z" />
      </g>
      <rect className="rs-cuerpo" x="8" y="19" width="24" height="16" rx="2" />
      <rect className="rs-cinta" x="17.5" y="19" width="5" height="16" />
      <g className="rs-tapa">
        <rect className="rs-cuerpo" x="6" y="13" width="28" height="7" rx="2" />
        <rect className="rs-cinta" x="17.5" y="13" width="5" height="7" />
        <path className="rs-mono" d="M20 13c-3-6-9-5-8-2 .5 2 4 2 8 2Zm0 0c3-6 9-5 8-2-.5 2-4 2-8 2Z" />
      </g>
    </svg>
  );
}

/** Hojas y pétalos que saltan al abrir la caja. */
function Confeti() {
  return (
    <span className="rs-confeti" aria-hidden>
      {Array.from({ length: 16 }, (_, i) => {
        const a = (-90 + (i - 7.5) * 13) * (Math.PI / 180);
        const d = 52 + (i % 4) * 17;
        return <i key={i} data-t={i % 4} style={{ '--x': `${Math.round(Math.cos(a) * d)}px`, '--y': `${Math.round(Math.sin(a) * d)}px`, '--g': `${(i % 2 ? 1 : -1) * (140 + i * 22)}deg`, '--d': `${(i % 5) * 35}ms` } as CSSProperties} />;
      })}
    </span>
  );
}

/**
 * Avance hacia los regalos sorpresa. `visible` evita gastar la animación en un carrito cerrado; `ayuda` es lo que el
 * vivero paga del envío elegido, si aplica.
 */
export default function RegalosSorpresa({ compra, visible = true, ayuda = 0 }: { compra: number; visible?: boolean; ayuda?: number }) {
  const regalos = useDisponibles();
  const [abriendo, setAbriendo] = useState<string[]>([]);
  const reloj = useRef<ReturnType<typeof setTimeout>>();
  const ganados = regalos.filter((r) => compra >= r.desde);
  const firma = ganados.map((r) => r.productId).join('|');

  useEffect(() => {
    if (!visible) return;
    const ids = firma ? firma.split('|') : [];
    const vistos = leerVistos();
    const nuevos = ids.filter((id) => !vistos.includes(id));
    guardarVistos(ids); // si la compra baja y vuelve a subir, la caja se abre otra vez
    if (!nuevos.length) return;
    setAbriendo(nuevos);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setAbriendo([]), 2600);
  }, [firma, visible]);
  useEffect(() => () => clearTimeout(reloj.current), []);

  if (compra <= 0 || (!regalos.length && ayuda <= 0)) return null;

  const i = ganados.length;
  const sigue = regalos[i];
  const base = i ? regalos[i - 1].desde : 0;
  const tramo = sigue ? (compra - base) / (sigue.desde - base) : 0;
  const avance = regalos.length ? ((i + tramo) / regalos.length) * 100 : 100;
  const cerca = sigue && tramo >= 0.75;
  const cual = sigue ? ORDINAL[i] ?? '' : '';

  return (
    <section className="rs" data-cerca={cerca ? 'true' : undefined} data-abriendo={abriendo.length ? 'true' : undefined} aria-label="Regalos por tu compra">
      {regalos.length > 0 && (
        <>
          <p className="rs-texto" role="status">
            {sigue
              ? <>{cerca ? '¡Ya casi! ' : ''}Te faltan <strong>{formatCOP(sigue.desde - compra)}</strong> para tu {cual}<em>regalo sorpresa</em></>
              : <><em>{regalos.length > 1 ? '¡Desbloqueaste todos tus regalos!' : '¡Desbloqueaste tu regalo!'}</em></>}
          </p>
          <div className="rs-pista" aria-hidden>
            <span className="rs-riel"><i style={{ transform: `scaleX(${avance / 100})` }} /></span>
            {regalos.map((r, n) => (
              <span key={r.productId} className="rs-hito" data-ganado={n < i ? 'true' : undefined} data-sigue={n === i ? 'true' : undefined} data-nuevo={abriendo.includes(r.productId) ? 'true' : undefined} style={{ left: `${((n + 1) / regalos.length) * 100}%` }}>
                <Caja abierta={n < i} />
                {abriendo.includes(r.productId) && <Confeti />}
              </span>
            ))}
          </div>
        </>
      )}
      {(ganados.length > 0 || ayuda > 0) && (
        <ul className="rs-ganados">
          {ganados.map((r) => (
            <li key={r.productId} data-nuevo={abriendo.includes(r.productId) ? 'true' : undefined}>
              <strong>{r.nombre}</strong><small>{r.frase}</small>
            </li>
          ))}
          {ayuda > 0 && <li className="rs-ayuda"><strong>Y pagamos {formatCOP(ayuda)} de tu envío</strong></li>}
        </ul>
      )}
    </section>
  );
}

/** Renglones de los regalos en el resumen de la compra. */
export function LineasRegalo({ compra }: { compra: number }) {
  const disponibles = useDisponibles();
  return (
    <>
      {regalosDe(compra).filter((r) => disponibles.includes(r)).map((r) => (
        <div key={r.productId} className="linea-regalo"><span>{r.nombre}</span><span>Regalo</span></div>
      ))}
    </>
  );
}
