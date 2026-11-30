'use client';

import { useEffect, useState } from 'react';
import { CONTACTO } from '@/data/contacto';
import { PREGUNTAS, type PreguntaId } from '@/data/ayuda';
import { trackEvento } from '@/components/Trafico';
import { abrirCatalogo } from '@/components/BotonCatalogo';

/**
 * Lo que se abre al tocar el botón de ayuda: primero las respuestas, después seguir comprando y, si queda otra duda,
 * WhatsApp. La idea es que quien ya sabe lo que necesita compre solo.
 */
export default function PanelAyuda({ ruta, onCerrar }: { ruta: string; onCerrar: () => void }) {
  const [abierta, setAbierta] = useState<PreguntaId | null>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  const enProducto = ruta.startsWith('/producto/');
  const comprando = ruta.startsWith('/carrito') || ruta.startsWith('/checkout');

  const seguir = () => {
    onCerrar();
    if (comprando) return;
    if (enProducto) {
      const boton = [...document.querySelectorAll('button')].find((b) => /A[ñn]adir al carrito/.test(b.textContent ?? ''));
      boton?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else abrirCatalogo();
  };

  return (
    <>
      <div className="ayuda-fondo" onClick={onCerrar} />
      <div className="panel-ayuda" role="dialog" aria-label="Ayuda para comprar">
        <div className="ayuda-cabeza">
          <strong>¿Te ayudamos?</strong>
          <button type="button" onClick={onCerrar} aria-label="Cerrar la ayuda">×</button>
        </div>
        <div className="ayuda-lista">
          {PREGUNTAS.map((p) => (
            <div key={p.id}>
              <button
                type="button"
                className="ayuda-pregunta"
                aria-expanded={abierta === p.id}
                onClick={() => {
                  if (abierta !== p.id) trackEvento('ayuda', { pregunta: p.id });
                  setAbierta(abierta === p.id ? null : p.id);
                }}
              >
                {p.pregunta}<span aria-hidden>{abierta === p.id ? '−' : '+'}</span>
              </button>
              {abierta === p.id && <p>{p.respuesta}</p>}
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-primary ayuda-seguir" onClick={seguir}>
          {comprando ? 'Seguir con mi compra' : enProducto ? 'Comprar este producto' : 'Ver productos'} <span className="btn-arrow">→</span>
        </button>
        {/* WhatsAppSeguimiento le pone el mensaje según la página y cuenta el clic. */}
        <a className="ayuda-whatsapp" href={CONTACTO.whatsappUrl} target="_blank" rel="noopener noreferrer">
          Tengo otra duda: escribir por WhatsApp
        </a>
      </div>
    </>
  );
}
