'use client';

import { useState } from 'react';
import { formatCOP } from '@/data/catalog';
import { crearEnlace, MAX_CANTIDAD, type LineaEnlace } from '@/lib/enlace-compra';

interface Producto { id: string; nombre: string; precio: number; colores: string[]; tallas: string[] }
interface Props {
  tienda: string;
  productos: Producto[];
  cupones: Array<{ codigo: string; pct: number; minimo: number }>;
  rapidas: Array<{ titulo: string; texto: string }>;
}

const plano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function EnlacesAdmin({ tienda, productos, cupones, rapidas }: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [lineas, setLineas] = useState<LineaEnlace[]>([]);
  const [cupon, setCupon] = useState('');
  const [copiado, setCopiado] = useState('');

  const porId = new Map(productos.map((p) => [p.id, p]));
  const palabras = plano(busqueda).split(/\s+/).filter(Boolean);
  const encontrados = palabras.length ? productos.filter((p) => palabras.every((x) => plano(p.nombre).includes(x))).slice(0, 12) : [];
  const enlace = lineas.length ? crearEnlace(tienda, lineas, cupon) : '';
  const total = lineas.reduce((s, l) => s + (porId.get(l.id)?.precio ?? 0) * l.cantidad, 0);
  const mensaje = `¡Listo! Aquí tienes tu pedido:\n${lineas.map((l) => `• ${l.cantidad} × ${porId.get(l.id)?.nombre}`).join('\n')}\nSolo pones tus datos, ves el valor del envío y pagas:\n${enlace}`;

  const cambiar = (i: number, c: Partial<LineaEnlace>) => setLineas((l) => l.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const copiar = async (texto: string, llave: string) => {
    try { await navigator.clipboard.writeText(texto); setCopiado(llave); setTimeout(() => setCopiado(''), 2000); } catch { window.alert('No se pudo copiar: selecciona el texto y cópialo.'); }
  };

  return (
    <>
      <div className="adm-pagehead"><div><h1 className="adm-title">Enlaces de compra</h1><p className="adm-desc">Arma el pedido, envía el enlace por el chat y el cliente solo pone sus datos y paga.</p></div></div>

      <section className="adm-card pad" style={{ marginBottom: 16, display: 'grid', gap: 14 }}>
        <div className="adm-field">
          <label htmlFor="en-buscar">1. Busca los productos</label>
          <input id="en-buscar" className="adm-input" placeholder="Por ej.: arándano" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        {encontrados.map((p) => (
          <div key={p.id} className="adm-row" style={{ justifyContent: 'space-between', gap: 10 }}>
            <span style={{ minWidth: 0 }}>{p.nombre} · <b>{formatCOP(p.precio)}</b></span>
            <button type="button" className="adm-btn sm ghost" onClick={() => { setLineas((l) => [...l, { id: p.id, color: 0, talla: 0, cantidad: 1 }]); setBusqueda(''); }}>Agregar</button>
          </div>
        ))}
        {palabras.length > 0 && encontrados.length === 0 && <p className="adm-hint">No hay productos disponibles con ese nombre.</p>}

        {lineas.map((l, i) => {
          const p = porId.get(l.id)!;
          return (
            <div key={`${l.id}-${i}`} className="adm-row" style={{ gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--a-line)', paddingTop: 12 }}>
              <b style={{ flex: '1 1 220px', minWidth: 0 }}>{p.nombre}</b>
              {p.colores.length > 1 && <select className="adm-select" style={{ width: 'auto' }} aria-label="Variedad" value={l.color} onChange={(e) => cambiar(i, { color: Number(e.target.value) })}>{p.colores.map((c, j) => <option key={c} value={j}>{c}</option>)}</select>}
              {p.tallas.length > 1 && <select className="adm-select" style={{ width: 'auto' }} aria-label="Presentación" value={l.talla} onChange={(e) => cambiar(i, { talla: Number(e.target.value) })}>{p.tallas.map((t, j) => <option key={t} value={j}>{t}</option>)}</select>}
              <input className="adm-input" style={{ width: 80 }} type="number" inputMode="numeric" min={1} max={MAX_CANTIDAD} aria-label="Cantidad" value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: Math.max(1, Math.min(MAX_CANTIDAD, Math.floor(Number(e.target.value)) || 1)) })} />
              <button type="button" className="adm-btn sm danger" onClick={() => setLineas((x) => x.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          );
        })}

        {lineas.length > 0 && (
          <>
            {cupones.length > 0 && (
              <div className="adm-field">
                <label htmlFor="en-cupon">Cupón (opcional; se valida al pagar)</label>
                <select id="en-cupon" className="adm-select" value={cupon} onChange={(e) => setCupon(e.target.value)}>
                  <option value="">Sin cupón</option>
                  {cupones.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} · {c.pct}% (mínimo {formatCOP(c.minimo)})</option>)}
                </select>
              </div>
            )}
            <div className="adm-field">
              <label htmlFor="en-enlace">2. Envía este mensaje · productos {formatCOP(total)} sin envío</label>
              <textarea id="en-enlace" className="adm-textarea" readOnly rows={6} style={{ height: 'auto', padding: 12 }} value={mensaje} onFocus={(e) => e.target.select()} />
            </div>
            <div className="adm-row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="adm-btn" onClick={() => copiar(mensaje, 'mensaje')}>{copiado === 'mensaje' ? '¡Copiado!' : 'Copiar mensaje'}</button>
              <button type="button" className="adm-btn line" onClick={() => copiar(enlace, 'enlace')}>{copiado === 'enlace' ? '¡Copiado!' : 'Copiar solo el enlace'}</button>
            </div>
          </>
        )}
      </section>

      <section className="adm-card pad" style={{ display: 'grid', gap: 14 }}>
        <div>
          <h2 className="adm-h2">Respuestas rápidas para WhatsApp Business</h2>
          <p className="adm-hint">Cópialas en WhatsApp Business → Herramientas → Respuestas rápidas. La primera va en «Mensaje de bienvenida».</p>
        </div>
        {rapidas.map((r) => (
          <div key={r.titulo} style={{ borderTop: '1px solid var(--a-line)', paddingTop: 12 }}>
            <div className="adm-row" style={{ justifyContent: 'space-between', gap: 10 }}>
              <b>{r.titulo}</b>
              <button type="button" className="adm-btn sm ghost" onClick={() => copiar(r.texto, r.titulo)}>{copiado === r.titulo ? '¡Copiado!' : 'Copiar'}</button>
            </div>
            <p style={{ whiteSpace: 'pre-line', fontSize: 13.5, marginTop: 6, color: 'var(--a-mute)' }}>{r.texto}</p>
          </div>
        ))}
      </section>
    </>
  );
}
