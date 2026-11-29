'use client';

import { useCart } from '@/context/CartContext';
import { formatCOP } from '@/data/catalog';

/**
 * Aviso del pedido que quedó sin pagar, para retomarlo en vez de crear otro. Se usa enlace normal (carga completa):
 * la etiqueta de anuncios no debe seguir activa en la página del pedido.
 */
export default function AvisoPedidoPendiente({ alSalir }: { alSalir?: () => void }) {
  const { pendiente, ocultarPendiente } = useCart();
  if (!pendiente || pendiente.oculto) return null;
  return (
    <div className="pedido-pendiente" role="status">
      <p>
        <b>Tu pedido {pendiente.ref} está sin pagar.</b>
        <span>{formatCOP(pendiente.total)} · Si ya pagaste, la confirmación puede tardar unos minutos.</span>
      </p>
      <div>
        <a className="btn btn-primary btn-sm" href={`/pedido/${pendiente.ref}`} onClick={alSalir}>Continuar pago <span className="btn-arrow">→</span></a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={ocultarPendiente}>Ocultar</button>
      </div>
    </div>
  );
}
