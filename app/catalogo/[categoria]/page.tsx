import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CATEGORIES } from '@/data/catalog';
import { SEO_CATEGORIAS } from '@/data/seo-categorias';
import { getProductsByCategory } from '@/lib/catalog/store';
import { baseUrl } from '@/lib/seo';
import { tituloSeo } from '@/lib/seo-producto';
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
  const seo = SEO_CATEGORIAS[cat.id];
  const titulo = seo?.titulo ?? `${cat.name} — Catálogo`;
  const descripcion = seo?.descripcion ?? cat.blurb;
  const url = `${baseUrl()}/catalogo/${cat.id}`;
  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: `/catalogo/${cat.id}` },
    ...(seo?.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title: titulo, description: descripcion, url, type: 'website' },
  };
}

export default async function CategoryPage({ params }: Props) {
  const cat = CATEGORIES.find((c) => c.id === params.categoria);
  if (!cat) notFound();

  const seo = SEO_CATEGORIAS[cat.id];
  const products = await getProductsByCategory(params.categoria);
  const base = baseUrl();

  const datosEstructurados: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: base },
        { '@type': 'ListItem', position: 2, name: seo?.h1 ?? cat.name, item: `${base}/catalogo/${cat.id}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: seo?.h1 ?? cat.name,
      itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}/producto/${p.id}`, name: tituloSeo(p) })),
    },
  ];
  if (seo && seo.preguntas.length > 0) {
    datosEstructurados.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: seo.preguntas.map((q) => ({ '@type': 'Question', name: q.pregunta, acceptedAnswer: { '@type': 'Answer', text: q.respuesta } })),
    });
  }

  return (
    <div className="page-section pag-categoria">
      {datosEstructurados.map((ld, i) => (
        // eslint-disable-next-line react/no-danger
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ))}
      <div className="container">
        <nav className="cat-miga" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <BotonCatalogo style={{ color: 'var(--fg-dim)', fontSize: 13, fontFamily: 'var(--font-mono)' }}>Catálogo</BotonCatalogo>
          <span style={{ color: 'var(--fg-mute)' }}>/</span>
          <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)' }}>{cat.name}</span>
        </nav>

        <div className="cat-cabecera">
          <div className="eyebrow">{products.length} PRODUCTOS</div>
          <h1 className="display" style={{ fontSize: 'clamp(40px, 6vw, 96px)' }}>
            {seo?.h1 ?? cat.name}<em style={{ color: 'var(--accent)' }}>.</em>
          </h1>
          <p className="solo-pc" style={{ color: 'var(--fg-dim)', maxWidth: 480, marginTop: 20, fontSize: 17, lineHeight: 1.6 }}>{cat.blurb}</p>
        </div>

        {/* Other categories */}
        <div className="fila-deslizable cat-otras">
          <span className="chip active solo-celular" aria-current="page">{cat.name}</span>
          {CATEGORIES.filter((c) => c.id !== params.categoria && !SEO_CATEGORIAS[c.id]?.noindex).map((c) => (
            <Link key={c.id} href={`/catalogo/${c.id}`} className="chip">{c.name}</Link>
          ))}
        </div>

        <GrillaConClima products={products} />

        {/* Texto para quien busca en Google: visible, con enlaces a los productos y respuestas reales. */}
        {seo && seo.intro.length > 0 && (
          <section style={{ maxWidth: 860, margin: '72px 0 24px' }} aria-labelledby="cat-seo-titulo">
            <h2 id="cat-seo-titulo" className="display" style={{ fontSize: 'clamp(26px, 3.6vw, 40px)', marginBottom: 16 }}>
              Comprar {seo.h1.charAt(0).toLowerCase() + seo.h1.slice(1)} en Colombia
            </h2>
            {seo.intro.map((p, i) => (
              <p key={i} style={{ color: 'var(--fg-dim)', lineHeight: 1.75, fontSize: 16, marginBottom: 16 }}>{p}</p>
            ))}
            {products.length > 0 && (
              <p style={{ color: 'var(--fg-dim)', lineHeight: 1.9, fontSize: 15 }}>
                <strong style={{ color: 'var(--fg)' }}>En esta categoría:</strong>{' '}
                {products.slice(0, 14).map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && ' · '}
                    <Link href={`/producto/${p.id}`} style={{ color: 'var(--accent)' }}>{tituloSeo(p).split(/\s[–(]/)[0]}</Link>
                  </span>
                ))}
              </p>
            )}
            {seo.preguntas.length > 0 && (
              <>
                <h2 className="display" style={{ fontSize: 'clamp(24px, 3.2vw, 34px)', margin: '40px 0 16px' }}>Preguntas frecuentes</h2>
                <dl style={{ display: 'grid', gap: 18, margin: 0 }}>
                  {seo.preguntas.map((q) => (
                    <div key={q.pregunta}>
                      <dt style={{ fontWeight: 600, marginBottom: 4 }}>{q.pregunta}</dt>
                      <dd style={{ margin: 0, color: 'var(--fg-dim)', lineHeight: 1.65 }}>{q.respuesta}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
