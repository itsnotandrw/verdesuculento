'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import ProductShape from './ProductShape';
import type { Product } from '@/types';

/** Foto del producto en el carrito y en el resumen de compra; si no hay (o ya no existe), el dibujo de su categoría. */
export default function FotoCarrito({ product, color }: { product: Product; color?: string }) {
  const foto = product.images[0];
  const [rota, setRota] = useState(false);
  useEffect(() => setRota(false), [foto]);
  if (!foto || rota) return <ProductShape product={product} activeColorHex={color} />;
  return <Image src={foto} alt="" fill sizes="96px" style={{ objectFit: 'cover' }} onError={() => setRota(true)} />;
}
