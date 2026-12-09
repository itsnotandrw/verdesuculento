'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CartItem, Product, ProductColor } from '@/types';
import { usePromo } from '@/context/PromoContext';
import type { PrecioProducto } from '@/lib/promo-precios';
import { trackEvento } from '@/components/Trafico';
import { conversionAds, medirCompra } from '@/lib/google-ads';
import { metaAgregar } from '@/lib/meta-pixel';
import { CLAVE_PENDIENTE, desenlace, escribirPendiente, interpretarPendiente, leerPendiente, type PedidoPendiente } from '@/lib/pedido-pendiente';
import { estaAgotado } from '@/hooks/useAgotados';

interface AddOptions {
  color?: ProductColor;
  size?: string;
  qty?: number;
}

interface CartContextValue {
  items: CartItem[];
  count: number;
  /** Suma de las líneas con las campañas vigentes (antes del cupón). */
  subtotal: number;
  /** Suma a precio de lista, sin promociones. */
  listSubtotal: number;
  /** Precio de una línea del carrito (con campañas). */
  linePrice: (item: CartItem) => PrecioProducto;
  /** Código de cupón escrito por el cliente (se valida contra el servidor). */
  couponCode: string;
  setCouponCode: (codigo: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  shipping: { dept: string; city: string; cost: number; days: string } | null;
  setShipping: (s: CartContextValue['shipping']) => void;
  add: (product: Product, opts?: AddOptions) => void;
  updateQty: (variantKey: string, delta: number) => void;
  remove: (variantKey: string) => void;
  clear: () => void;
  /** Pone en el carrito las cantidades de un enlace de compra (repetirlo no las duplica). */
  cargar: (lineas: Array<{ product: Product; color: ProductColor; size: string; qty: number }>) => void;
  /** El carrito ya se leyó del navegador (antes de eso está vacío sin estarlo). */
  listo: boolean;
  /** Pedido creado en este navegador que sigue sin pagar. */
  pendiente: PedidoPendiente | null;
  anotarPendiente: (pedido: PedidoPendiente) => void;
  ocultarPendiente: () => void;
  /** Con el estado de un pedido: si es el pendiente y ya se pagó, descuenta del carrito lo pedido. */
  resolverPedido: (ref: string, estadoPago: string, estadoPedido?: string) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

// El carrito se guarda en el navegador del cliente para que no se pierda al recargar o volver otro día.
const CLAVE = 'verde-carrito';
const VIGENCIA_MS = 30 * 24 * 60 * 60 * 1000;

function leerGuardado(crudo: string | null): { items: CartItem[]; cupon: string } | null {
  if (!crudo) return null;
  try {
    const d = JSON.parse(crudo) as { items?: unknown; cupon?: unknown; t?: number };
    if (!Array.isArray(d.items) || !d.t || Date.now() - d.t > VIGENCIA_MS) return null;
    // Solo líneas completas: un dato viejo o dañado no puede romper la tienda.
    const items = (d.items as CartItem[]).filter(
      (i) => i && typeof i.variantKey === 'string' && Number.isInteger(i.qty) && i.qty > 0 && i.color &&
        i.product && typeof i.product.id === 'string' && typeof i.product.price === 'number' && Array.isArray(i.product.images)
    );
    return { items, cupon: typeof d.cupon === 'string' ? d.cupon : '' };
  } catch {
    return null;
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [open, setOpen] = useState(false);
  const [shipping, setShipping] = useState<CartContextValue['shipping']>(null);
  const [couponCode, setCouponCode] = useState('');
  const [pendiente, setPendiente] = useState<PedidoPendiente | null>(null);
  const { precio } = usePromo();
  const linePrice = useCallback((item: CartItem) => precio(item.product, item.qty), [precio]);

  // Se lee después de montar (el servidor no conoce el carrito) y solo entonces se empieza a guardar.
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    const aplicar = (crudo: string | null) => {
      const g = leerGuardado(crudo);
      setItems(g?.items ?? []);
      setCouponCode(g?.cupon ?? '');
    };
    try { aplicar(localStorage.getItem(CLAVE)); } catch { /* sin almacenamiento: carrito solo en memoria */ }
    setPendiente(leerPendiente());
    setCargado(true);
    // Otra pestaña cambió el carrito.
    const otraPestana = (e: StorageEvent) => {
      if (e.key === CLAVE) aplicar(e.newValue);
      if (e.key === CLAVE_PENDIENTE) setPendiente(interpretarPendiente(e.newValue));
    };
    window.addEventListener('storage', otraPestana);
    return () => window.removeEventListener('storage', otraPestana);
  }, []);
  useEffect(() => {
    if (!cargado) return;
    try {
      if (items.length === 0 && !couponCode) { localStorage.removeItem(CLAVE); return; }
      const previo = leerGuardado(localStorage.getItem(CLAVE));
      // Sin cambios no se reescribe (así dos pestañas no se contestan entre sí).
      if (previo && previo.cupon === couponCode && JSON.stringify(previo.items) === JSON.stringify(items)) return;
      localStorage.setItem(CLAVE, JSON.stringify({ items, cupon: couponCode, t: Date.now() }));
    } catch { /* almacenamiento lleno o bloqueado */ }
  }, [items, couponCode, cargado]);

  const add = useCallback((product: Product, opts: AddOptions = {}) => {
    if (estaAgotado(product.id)) return; // agotado: no se agrega
    trackEvento('carrito');
    conversionAds('carrito', product.price * (opts.qty ?? 1));
    void metaAgregar([{ id: product.id, qty: opts.qty ?? 1, price: product.price }]);
    const color = opts.color ?? product.colors[0];
    const size = opts.size ?? product.sizes[0];
    const variantKey = `${product.id}-${color.hex}-${size}`;
    setItems((prev) => {
      const existing = prev.find((i) => i.variantKey === variantKey);
      if (existing) {
        return prev.map((i) =>
          i.variantKey === variantKey ? { ...i, qty: i.qty + (opts.qty ?? 1) } : i
        );
      }
      return [...prev, { variantKey, product, color, size, qty: opts.qty ?? 1 }];
    });
    setOpen(true);
  }, []);

  const cargar = useCallback((lineas: Array<{ product: Product; color: ProductColor; size: string; qty: number }>) => {
    // Enlace de compra (/compra): no pasa por «añadir», así que el carrito se cuenta aquí.
    void metaAgregar(lineas.map((l) => ({ id: l.product.id, qty: l.qty, price: l.product.price })));
    setItems((prev) => {
      const nuevas = lineas.map((l) => ({ ...l, variantKey: `${l.product.id}-${l.color.hex}-${l.size}` }));
      const claves = new Set(nuevas.map((n) => n.variantKey));
      return [...prev.filter((i) => !claves.has(i.variantKey)), ...nuevas];
    });
  }, []);

  const updateQty = useCallback((variantKey: string, delta: number) => {
    setItems((prev) =>
      prev.flatMap((i) => {
        if (i.variantKey !== variantKey) return [i];
        const newQty = i.qty + delta;
        return newQty <= 0 ? [] : [{ ...i, qty: newQty }];
      })
    );
  }, []);

  const remove = useCallback((variantKey: string) => {
    setItems((prev) => prev.filter((i) => i.variantKey !== variantKey));
  }, []);

  // Se borra del navegador al instante: tras un pedido confirmado se cambia de página y no puede quedar el carrito viejo.
  const clear = useCallback(() => { setItems([]); setCouponCode(''); try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }, []);

  const anotarPendiente = useCallback((pedido: PedidoPendiente) => { escribirPendiente(pedido); setPendiente(pedido); }, []);

  const ocultarPendiente = useCallback(() => {
    const p = leerPendiente();
    if (!p) return;
    escribirPendiente({ ...p, oculto: true });
    setPendiente({ ...p, oculto: true });
  }, []);

  const resolverPedido = useCallback((ref: string, estadoPago: string, estadoPedido?: string) => {
    const p = leerPendiente();
    if (!p || p.ref !== ref) return;
    const fin = desenlace(estadoPago, estadoPedido);
    if (fin === 'pendiente') return;
    escribirPendiente(null);
    setPendiente(null);
    if (fin !== 'pagado') return; // rechazado o vencido: el carrito se conserva para reintentar
    // Se descuenta solo lo que iba en ese pedido: lo agregado después se queda.
    setItems((prev) =>
      prev.flatMap((i) => {
        const queda = i.qty - (p.lineas.find((l) => l.k === i.variantKey)?.q ?? 0);
        return queda <= 0 ? [] : [queda === i.qty ? i : { ...i, qty: queda }];
      })
    );
    setCouponCode('');
  }, []);

  // Con un pedido sin pagar, al abrir la tienda (o al volver a ella) se pregunta en qué quedó.
  useEffect(() => {
    if (!cargado) return;
    let vivo = true;
    let ultima = 0;
    const revisar = async () => {
      const p = leerPendiente();
      setPendiente(p);
      if (!p || Date.now() - ultima < 8_000) return;
      ultima = Date.now();
      try {
        // Con Wompi se le pregunta también a la pasarela, por si su aviso no ha llegado.
        if (p.metodo === 'WOMPI') await fetch(`/api/payments/status/${encodeURIComponent(p.pagoRef)}`, { cache: 'no-store' }).catch(() => undefined);
        const r = await fetch(`/api/orders/${p.ref}`, { cache: 'no-store' });
        if (!vivo) return;
        if (r.status === 404) { resolverPedido(p.ref, 'expired'); return; }
        if (!r.ok) return;
        const { order } = (await r.json()) as { order?: { paymentStatus: string; status: string; total: number } };
        if (!order || !vivo) return;
        if (order.paymentStatus === 'approved') void medirCompra(p.ref, order.total);
        resolverPedido(p.ref, order.paymentStatus, order.status);
      } catch { /* sin conexión: se reintenta la próxima vez */ }
    };
    const alVolver = () => { if (document.visibilityState === 'visible') void revisar(); };
    void revisar();
    window.addEventListener('pageshow', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vivo = false;
      window.removeEventListener('pageshow', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargado, resolverPedido]);

  // Mantiene los precios del carrito iguales a los del admin: al cambiar los productos y al abrir el carrito.
  const ids = Array.from(new Set(items.map((i) => i.product.id))).sort().join(',');
  useEffect(() => {
    if (!ids) return;
    let vivo = true;
    fetch(`/api/carrito/sync?ids=${encodeURIComponent(ids)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items: Array<{ id: string; name: string; price: number; category: string; image?: string }> } | null) => {
        if (!vivo || !j) return;
        const actual = new Map(j.items.map((p) => [p.id, p]));
        setItems((prev) => {
          let cambio = false;
          const next = prev.map((i) => {
            const p = actual.get(i.product.id);
            if (!p) return i;
            const foto = p.image ?? i.product.images[0];
            if (p.price === i.product.price && p.name === i.product.name && p.category === i.product.category && foto === i.product.images[0]) return i;
            cambio = true;
            const images = foto ? [foto, ...i.product.images.slice(1)] : i.product.images;
            return { ...i, product: { ...i.product, price: p.price, name: p.name, category: p.category, images } };
          });
          return cambio ? next : prev;
        });
      })
      .catch(() => undefined);
    return () => { vivo = false; };
  }, [ids, open]);

  const subtotal = items.reduce((s, i) => s + precio(i.product, i.qty).unit * i.qty, 0);
  const listSubtotal = items.reduce((s, i) => s + i.product.price * i.qty, 0);
  const count = items.reduce((s, i) => s + i.qty, 0);

  return (
    <CartContext.Provider value={{ items, count, subtotal, listSubtotal, linePrice, couponCode, setCouponCode, open, setOpen, shipping, setShipping, add, updateQty, remove, clear, cargar, listo: cargado, pendiente, anotarPendiente, ocultarPendiente, resolverPedido }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
