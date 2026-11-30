import { CreditCard, Handshake, Sprout } from 'lucide-react';
import { REPUTACION } from '@/data/reputacion';

/** Tres razones para confiar, donde se decide la compra. */
export default function ConfianzaCompra({ conReputacion = true }: { conReputacion?: boolean }) {
  return (
    <ul className="confianza">
      <li><CreditCard size={16} aria-hidden /> <span>Pago seguro con Wompi o Bre-B</span></li>
      <li><Sprout size={16} aria-hidden /> <span>Si tu planta no sobrevive al envío, la reponemos</span></li>
      {conReputacion && <li><Handshake size={16} aria-hidden /> <span>{REPUTACION.medalla} · {REPUTACION.ventas.toLocaleString('es-CO')} ventas · {REPUTACION.positivas}% positivas en Mercado Libre</span></li>}
    </ul>
  );
}
