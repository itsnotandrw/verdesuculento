import type { Metadata } from 'next';
import { getProductById } from '@/lib/catalog/store';
import { listarAgotados } from '@/lib/inventario';
import { leerEnlace } from '@/lib/enlace-compra';
import PrepararCompra from './PrepararCompra';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tu pedido está listo · Vivero Verde Suculento',
  robots: { index: false, follow: false },
};

export default async function CompraPage({ searchParams }: { searchParams: { p?: string | string[]; cupon?: string | string[] } }) {
  const uno = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';
  const { lineas, cupon } = leerEnlace(uno(searchParams.p), uno(searchParams.cupon));
  const agotados = new Set(await listarAgotados().catch(() => [] as string[]));

  // Los productos, precios y existencias salen del catálogo de hoy, no del enlace.
  const disponibles = [];
  let faltan = 0;
  for (const l of lineas) {
    const producto = await getProductById(l.id);
    if (!producto || producto.activo === false || agotados.has(l.id)) { faltan++; continue; }
    disponibles.push({
      producto,
      color: producto.colors[l.color] ?? producto.colors[0],
      talla: producto.sizes[l.talla] ?? producto.sizes[0],
      cantidad: l.cantidad,
    });
  }

  return <PrepararCompra lineas={disponibles} cupon={cupon} faltan={faltan} />;
}
