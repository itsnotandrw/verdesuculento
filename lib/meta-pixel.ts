'use client';

/**
 * Píxel de Meta (Facebook e Instagram): mide qué anuncios terminan en «ver producto», «agregar al carrito», «iniciar pago»
 * y «compra». Mismo criterio que lib/google-ads.ts:
 *  - Solo se carga si el visitante no rechazó las cookies de anuncios (aviso de cookies y /privacidad).
 *  - Nunca en /admin, /pedido ni /mis-pedidos: la referencia de un pedido es la llave para verlo y no debe llegar a Meta.
 *    La compra se cuenta cambiando un momento la dirección visible por una genérica (ver `medirCompra` en google-ads.ts).
 *  - Solo en el dominio público (o en desarrollo con NEXT_PUBLIC_META_LOCAL=1).
 *  - Sin NEXT_PUBLIC_META_PIXEL_ID configurado no hace nada.
 *
 * Los eventos de navegador llevan un `eventID`; la compra comparte el mismo con la API de conversiones (lib/meta-capi.ts)
 * para que Meta cuente una sola vez lo que le llega por los dos caminos.
 */

const ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '';
const CLAVE_COOKIES = 'verde-cookies'; // la misma preferencia que usa Google Ads
const CLAVE_FBCLID = 'verde-fbclid';

type Fbq = ((...args: unknown[]) => void) & { disablePushState?: boolean; allowDuplicatePageViews?: boolean; callMethod?: unknown };
type Ventana = Window & { fbq?: Fbq; _fbq?: Fbq };

const rechazado = () => {
  try { return localStorage.getItem(CLAVE_COOKIES) === 'no'; } catch { return false; }
};

export function metaActivo(): boolean {
  return (
    Boolean(ID) &&
    typeof window !== 'undefined' &&
    !rechazado() &&
    !location.pathname.startsWith('/admin') &&
    !location.pathname.startsWith('/pedido') &&
    !location.pathname.startsWith('/mis-pedidos') &&
    (/^(www\.)?viveroverdesuculento\.co$/.test(location.hostname) || process.env.NEXT_PUBLIC_META_LOCAL === '1')
  );
}

let cargando: Promise<Fbq | null> | null = null;

/** Carga el script de Meta una vez. Nada se envía antes de que termine de cargar (así la dirección de la página es la de ese momento). */
function cargar(): Promise<Fbq | null> {
  if (cargando) return cargando;
  cargando = new Promise<Fbq | null>((resolver) => {
    try {
      const w = window as Ventana;
      if (!w.fbq) {
        // El arranque oficial de Meta: deja un fbq provisional hasta que llegue el script.
        const n: Fbq = function (...args: unknown[]) {
          const f = n as Fbq & { queue?: unknown[][] };
          if (f.callMethod) (f.callMethod as (...a: unknown[]) => void).apply(f, args);
          else (f.queue ??= []).push(args);
        } as Fbq;
        const f = n as Fbq & { push?: unknown; loaded?: boolean; version?: string; queue?: unknown[] };
        f.push = n; f.loaded = true; f.version = '2.0'; f.queue = [];
        w.fbq = n;
        if (!w._fbq) w._fbq = n;
      }
      let hecho = false;
      const terminar = (f: Fbq | null) => { if (!hecho) { hecho = true; resolver(f); } };
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      s.onload = () => {
        const f = w.fbq;
        if (!f) return terminar(null);
        f.disablePushState = true; // las páginas se cuentan a mano, una vez por cambio de ruta
        f('set', 'autoConfig', false, ID); // sin lectura automática de botones ni de datos de la página
        f('init', ID);
        terminar(f);
      };
      s.onerror = () => terminar(null);
      document.head.appendChild(s);
      setTimeout(() => terminar(null), 6000);
    } catch { resolver(null); }
  });
  return cargando;
}

export const nuevoIdEvento = (): string => {
  try { return crypto.randomUUID(); } catch { return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
};

/** Envía un evento estándar. Devuelve si se envió; nunca lanza ni rompe la página. */
export async function metaEvento(nombre: 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase', datos?: Record<string, unknown>, eventId?: string): Promise<boolean> {
  try {
    capturarFbclid();
    if (!metaActivo()) return false;
    const f = await cargar();
    if (!f || !metaActivo()) return false;
    f('track', nombre, datos ?? {}, eventId ? { eventID: eventId } : {});
    return true;
  } catch { return false; }
}

/** Se llama en cada cambio de página. */
export function paginaMeta() {
  void metaEvento('PageView');
}

export interface ItemMeta { id: string; qty: number; price: number }

/** Los datos de producto que Meta pide para los anuncios de catálogo y la optimización. */
export function contenidoMeta(items: ItemMeta[]) {
  return {
    content_type: 'product',
    content_ids: items.map((i) => i.id),
    contents: items.map((i) => ({ id: i.id, quantity: i.qty, item_price: i.price })),
    num_items: items.reduce((s, i) => s + i.qty, 0),
    value: Math.round(items.reduce((s, i) => s + i.qty * i.price, 0)),
    currency: 'COP',
  };
}

export const metaVerProducto = (p: { id: string; name: string; price: number }) =>
  metaEvento('ViewContent', { content_type: 'product', content_ids: [p.id], content_name: p.name, value: Math.round(p.price), currency: 'COP' });

export const metaAgregar = (items: ItemMeta[]) => metaEvento('AddToCart', contenidoMeta(items), nuevoIdEvento());

export const metaIniciarPago = (items: ItemMeta[]) => metaEvento('InitiateCheckout', contenidoMeta(items), nuevoIdEvento());

/** La compra: mismo `eventID` que la API de conversiones (resumen de la referencia, ver `medirCompra`). */
export const metaCompra = (valor: number, idEvento: string) =>
  metaEvento('Purchase', { value: Math.round(valor), currency: 'COP' }, idEvento);

// ---------- identificadores para la API de conversiones (solo si el visitante no rechazó las cookies)

/** Guarda el `fbclid` de un clic en un anuncio: /compra y otras páginas lo pierden al redirigir. */
export function capturarFbclid() {
  try {
    if (rechazado()) return;
    const id = new URLSearchParams(location.search).get('fbclid');
    if (id && /^[A-Za-z0-9_-]{10,400}$/.test(id)) localStorage.setItem(CLAVE_FBCLID, JSON.stringify({ id, t: Date.now() }));
  } catch { /* sin almacenamiento */ }
}

const cookie = (nombre: string) => {
  const m = document.cookie.split('; ').find((c) => c.startsWith(`${nombre}=`));
  return m ? decodeURIComponent(m.slice(nombre.length + 1)) : undefined;
};

/** `null` = el visitante rechazó las cookies: no se manda nada de él a Meta. */
export function leerAtribucion(): { fbp?: string; fbc?: string } | null {
  try {
    if (rechazado()) return null;
    capturarFbclid();
    let fbc = cookie('_fbc');
    if (!fbc) {
      const g = JSON.parse(localStorage.getItem(CLAVE_FBCLID) ?? 'null') as { id?: string; t?: number } | null;
      // Formato oficial: fb.1.<milisegundos>.<fbclid> (el fbclid se manda tal cual, sin cambiar mayúsculas).
      if (g?.id && g.t && Date.now() - g.t < 90 * 86_400_000) fbc = `fb.1.${g.t}.${g.id}`;
    }
    return { fbp: cookie('_fbp'), fbc };
  } catch { return {}; }
}

export function borrarCookiesMeta() {
  try {
    for (const nombre of ['_fbp', '_fbc']) {
      for (const dominio of ['', `; domain=.${location.hostname.replace(/^www\./, '')}`]) document.cookie = `${nombre}=; path=/; max-age=0${dominio}`;
    }
    localStorage.removeItem(CLAVE_FBCLID);
  } catch { /* sin almacenamiento */ }
}
