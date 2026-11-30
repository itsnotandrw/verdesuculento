import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import type { Aviso } from '@/lib/salud';

const ETIQUETA = { urgente: ['bad', 'Urgente'], mejorar: ['warn', 'Por mejorar'], desarrollador: ['info', 'Desarrollador'] } as const;

/** Tarjeta del Resumen con lo que hay que arreglar y el botón que lleva a cada arreglo. */
export default function SaludTienda({ avisos }: { avisos: Aviso[] }) {
  const urgentes = avisos.filter((a) => a.nivel === 'urgente').length;
  const mejoras = avisos.filter((a) => a.nivel === 'mejorar').length;
  return (
    <section className="adm-card pad adm-salud" aria-labelledby="salud-titulo" style={{ marginBottom: 16 }}>
      <div className="adm-row" style={{ justifyContent: 'space-between', marginBottom: avisos.length ? 4 : 0 }}>
        <h2 className="adm-h2" id="salud-titulo" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {urgentes ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}Salud de la tienda
        </h2>
        <span className="adm-row" style={{ gap: 8 }}>
          {urgentes > 0 && <span className="adm-badge bad">{urgentes} {urgentes === 1 ? 'urgente' : 'urgentes'}</span>}
          {mejoras > 0 && <span className="adm-badge warn">{mejoras} por mejorar</span>}
          {avisos.length === 0 && <span className="adm-badge ok">Todo en orden</span>}
        </span>
      </div>
      {avisos.length === 0 && <p className="adm-hint">No hay nada pendiente por arreglar.</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {avisos.map((a) => (
          <li key={a.id} className="adm-salud-fila">
            <span className={`adm-badge ${ETIQUETA[a.nivel][0]}`}>{ETIQUETA[a.nivel][1]}</span>
            <div>
              <b>{a.titulo}</b>
              <p className="adm-hint">{a.detalle}</p>
            </div>
            {a.enlace && (a.enlace.externo
              ? <a className="adm-btn sm ghost" href={a.enlace.href} target="_blank" rel="noopener noreferrer">{a.enlace.texto}</a>
              : <Link className="adm-btn sm ghost" href={a.enlace.href}>{a.enlace.texto}</Link>)}
          </li>
        ))}
      </ul>
    </section>
  );
}
