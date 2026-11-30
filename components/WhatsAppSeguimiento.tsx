'use client';

import { useEffect } from 'react';
import { CONTACTO } from '@/data/contacto';
import { trackEvento } from '@/components/Trafico';
import { mensajeWa, paginaWa } from '@/lib/whatsapp';

function carritoGuardado() {
  try {
    const d = JSON.parse(localStorage.getItem('verde-carrito') ?? '{}') as { items?: Array<{ qty: number; product?: { name?: string } }> };
    return (d.items ?? []).flatMap((i) => (i.product?.name ? [{ nombre: i.product.name, cantidad: i.qty }] : []));
  } catch {
    return [];
  }
}

/**
 * Vigila TODOS los botones de WhatsApp de la tienda (también los que se agreguen después): al usarlos les pone el
 * mensaje según la página y cuenta el clic. El panel /admin no se toca.
 */
export default function WhatsAppSeguimiento() {
  useEffect(() => {
    const alUsar = (e: Event) => {
      const enlace = (e.target as Element | null)?.closest?.(`a[href*="wa.me/${CONTACTO.whatsappNumero}"]`) as HTMLAnchorElement | null;
      const ruta = location.pathname;
      if (!enlace || ruta.startsWith('/admin')) return;
      // El texto original del botón se guarda la primera vez: después el enlace ya lleva el mensaje armado.
      if (enlace.dataset.waTexto === undefined) enlace.dataset.waTexto = new URL(enlace.href).searchParams.get('text') ?? '';
      const mensaje = mensajeWa({
        origen: location.origin,
        ruta,
        titulo: document.querySelector('h1')?.textContent ?? undefined,
        textoPrevio: enlace.dataset.waTexto,
        carrito: carritoGuardado(),
      });
      enlace.href = `${CONTACTO.whatsappUrl}?text=${encodeURIComponent(mensaje)}`;
      // Se cuenta al abrirlo (clic, teclado o botón central), no al solo tocarlo o dejarlo presionado.
      if (e.type !== 'click' && !(e.type === 'auxclick' && (e as MouseEvent).button === 1)) return;
      const pagina = paginaWa(ruta);
      trackEvento('whatsapp', {
        pagina,
        boton: enlace.closest('.panel-ayuda') ? 'panel' : enlace.closest('.fa-wa') ? 'flotante' : enlace.closest('footer') ? 'pie' : 'contenido',
        producto: pagina === 'producto' ? ruta.split('/')[2] : undefined,
      });
    };
    const eventos = ['pointerdown', 'contextmenu', 'click', 'auxclick'];
    eventos.forEach((t) => document.addEventListener(t, alUsar, true));
    return () => eventos.forEach((t) => document.removeEventListener(t, alUsar, true));
  }, []);
  return null;
}
