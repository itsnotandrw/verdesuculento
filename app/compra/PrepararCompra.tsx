'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { CLAVE_ENLACE } from '@/lib/enlace-compra';
import BotonCatalogo from '@/components/BotonCatalogo';
import type { Product, ProductColor } from '@/types';

interface Linea { producto: Product; color: ProductColor; talla: string; cantidad: number }

/** Llena el carrito con lo del enlace y pasa al formulario de compra. */
export default function PrepararCompra({ lineas, cupon, faltan }: { lineas: Linea[]; cupon: string; faltan: number }) {
  const { listo, cargar, setCouponCode } = useCart();
  const router = useRouter();
  const hecho = useRef(false);

  useEffect(() => {
    if (!listo || hecho.current || lineas.length === 0) return;
    hecho.current = true;
    cargar(lineas.map((l) => ({ product: l.producto, color: l.color, size: l.talla, qty: l.cantidad })));
    if (cupon) setCouponCode(cupon);
    try { localStorage.setItem(CLAVE_ENLACE, String(Date.now())); } catch { /* sin almacenamiento */ }
    // Si falta algo se avisa antes de seguir; si está todo, directo al pago.
    if (faltan === 0) router.replace('/checkout');
  }, [listo, lineas, cupon, faltan, cargar, setCouponCode, router]);

  const completo = lineas.length > 0 && faltan === 0;

  return (
    <div className="page-section" style={{ paddingTop: 150, textAlign: 'center' }}>
      <div className="container" style={{ maxWidth: 520 }}>
        <h1 className="display" style={{ fontSize: 'clamp(34px, 8vw, 56px)', marginBottom: 18 }}>
          {completo ? 'Preparando tu pedido…' : lineas.length > 0 ? 'Tu pedido está casi listo.' : 'Este enlace ya no está disponible.'}
        </h1>
        {completo && <p><span className="spinner-sm" /></p>}
        {!completo && lineas.length > 0 && (
          <>
            <p style={{ color: 'var(--fg-dim)', lineHeight: 1.6, marginBottom: 24 }}>
              {faltan === 1 ? 'Un producto ya no está disponible' : `${faltan} productos ya no están disponibles`}. Dejamos en tu carrito los demás.
            </p>
            <a href="/checkout" className="btn btn-primary">Continuar con la compra <span className="btn-arrow">→</span></a>
          </>
        )}
        {lineas.length === 0 && <BotonCatalogo className="btn btn-primary">Ver productos <span className="btn-arrow">→</span></BotonCatalogo>}
      </div>
    </div>
  );
}
