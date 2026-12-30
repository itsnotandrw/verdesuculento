'use client';

import { formatCOP } from '@/data/catalog';
import { useAgotado } from '@/hooks/useAgotados';
import { APOYO_ENVIO, ENVIO_GRATIS, REGALO, tieneRegalo } from '@/lib/beneficios';

/** Lo que ya ganó la compra (regalo, mitad del envío) y cuánto falta para lo siguiente. */
export default function Beneficios({ compra, conEnvio = true }: { compra: number; conEnvio?: boolean }) {
  const sinRegalo = useAgotado(REGALO.productId) || !REGALO.activo;
  if (compra <= 0) return null;
  const metas = [
    ...(sinRegalo ? [] : [{ desde: REGALO.desde, falta: 'te regalamos micorrizas (500 g)', listo: `Regalo: ${REGALO.nombre}`, nota: 'Ayudan a que la planta enraíce mejor' }]),
    ...(conEnvio && APOYO_ENVIO.activo ? [{ desde: APOYO_ENVIO.desde, falta: 'pagamos la mitad de tu envío', listo: 'Pagamos la mitad de tu envío', nota: `Hasta ${formatCOP(APOYO_ENVIO.tope)}, en envíos por transportadora` }] : []),
    ...(conEnvio && ENVIO_GRATIS.activo ? [{ desde: ENVIO_GRATIS.desde, falta: 'el envío te sale gratis', listo: 'Envío gratis', nota: 'Con la transportadora más económica para tu municipio' }] : []),
  ];
  if (!metas.length) return null;
  const gratis = ENVIO_GRATIS.activo && compra >= ENVIO_GRATIS.desde;
  // Con el envío gratis ya no se anuncia la mitad.
  const ganadas = metas.filter((m) => compra >= m.desde && !(gratis && m.desde === APOYO_ENVIO.desde));
  const sigue = metas.find((m) => compra < m.desde);
  return (
    <div className="beneficios" data-listo={ganadas.length ? 'true' : undefined} role="status">
      {ganadas.map((m) => <span key={m.desde} className="beneficio-listo">✓ {m.listo}</span>)}
      {sigue && (
        <>
          <span>Agrega <strong>{formatCOP(sigue.desde - compra)}</strong> más y {sigue.falta}</span>
          <small>{sigue.nota}</small>
          <span className="beneficios-barra" aria-hidden><i style={{ width: `${(compra / sigue.desde) * 100}%` }} /></span>
        </>
      )}
    </div>
  );
}

/** Renglón del regalo en el resumen de la compra. */
export function LineaRegalo({ compra }: { compra: number }) {
  const agotado = useAgotado(REGALO.productId);
  if (agotado || !tieneRegalo(compra)) return null;
  return (
    <div className="linea-regalo"><span>{REGALO.nombre}</span><span>Regalo</span></div>
  );
}
