import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CATEGORIES, formatCOP } from '@/data/catalog';
import { getProductsByCategory } from '@/lib/catalog/store';
import GrillaConClima from '@/components/GrillaConClima';
import BotonCatalogo from '@/components/BotonCatalogo';

interface Props {
  params: { categoria: string };
}

export const revalidate = 60;

export async function generateStaticParams() {
  return CATEGORIES.map((c) => ({ categoria: c.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const cat = CATEGORIES.find((c) => c.id === params.categoria);
  if (!cat) return {};
  return {
    title: `${cat.name} — Catálogo`,
    description: cat.blurb,
    alternates: { canonical: `/catalogo/${cat.id}` },
  };
}

export default async function CategoryPage({ params }: Props) {
  const cat = CATEGORIES.find((c) => c.id === params.categoria);
  if (!cat) notFound();

  const products = await getProductsByCategory(params.categoria);

  return (
    <div className="page-section pag-categoria">
      <div className="container">
        <nav className="cat-miga" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <BotonCatalogo style={{ color: 'var(--fg-dim)', fontSize: 13, fontFamily: 'var(--font-mono)' }}>Catálogo</BotonCatalogo>
          <span style={{ color: 'var(--fg-mute)' }}>/</span>
          <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)' }}>{cat.name}</span>
        </nav>

        <div className="cat-cabecera">
          <div className="eyebrow">{products.length} PRODUCTOS</div>
          <h1 className="display" style={{ fontSize: 'clamp(56px, 8vw, 120px)' }}>
            {cat.name}<em style={{ color: 'var(--accent)' }}>.</em>
          </h1>
          <p className="solo-pc" style={{ color: 'var(--fg-dim)', maxWidth: 480, marginTop: 20, fontSize: 17, lineHeight: 1.6 }}>{cat.blurb}</p>
        </div>

        {/* Other categories */}
        <div className="fila-deslizable cat-otras">
          <span className="chip active solo-celular" aria-current="page">{cat.name}</span>
          {CATEGORIES.filter((c) => c.id !== params.categoria).map((c) => (
            <Link key={c.id} href={`/catalogo/${c.id}`} className="chip">{c.name}</Link>
          ))}
        </div>

        <GrillaConClima products={products} />
      </div>
    </div>
  );
}
