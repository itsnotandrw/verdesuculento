import type { Metadata } from 'next';
import { getAllProducts } from '@/lib/catalog/store';
import { getPromoConfig } from '@/lib/promotions-store';
import { vigente } from '@/lib/promotions';
import { listarAgotados } from '@/lib/inventario';
import { PREGUNTAS } from '@/data/ayuda';
import { baseUrl } from '@/lib/seo';
import EnlacesAdmin from './EnlacesAdmin';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Enlaces de compra · Panel',
  robots: { index: false, follow: false },
};

export default async function AdminEnlacesPage() {
  const [productos, config, agotados] = await Promise.all([getAllProducts(), getPromoConfig(), listarAgotados().catch(() => [] as string[])]);
  const sin = new Set(agotados);
  const tienda = baseUrl();
  const rapidas = [
    { titulo: 'Respuesta automática', texto: `¡Hola! Gracias por escribir a Vivero Verde Suculento. Puedes ver precios, calcular tu envío y comprar en minutos aquí: ${tienda}\nSi tienes otra duda, déjala escrita y te respondemos.` },
    ...PREGUNTAS.map((p) => ({ titulo: p.pregunta, texto: `${p.respuesta}\nCompra aquí: ${tienda}` })),
  ];
  return (
    <EnlacesAdmin
      tienda={tienda}
      productos={productos.filter((p) => !sin.has(p.id)).map((p) => ({ id: p.id, nombre: p.name, precio: p.price, colores: p.colors.map((c) => c.name), tallas: p.sizes }))}
      cupones={config.coupons.filter((c) => vigente(c)).map((c) => ({ codigo: c.code, pct: c.pct, minimo: c.minPurchase }))}
      rapidas={rapidas}
    />
  );
}
