import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ARTICLES } from '@/data/catalog';
import { CONTACTO } from '@/data/contacto';
import { getProductById } from '@/lib/catalog/store';
import { baseUrl } from '@/lib/seo';
import { tituloSeo } from '@/lib/seo-producto';
import { formatCOP } from '@/data/catalog';

const ARTICLE_PHOTOS: Record<string, string> = {
  'cultivar-arandanos': '/images/diario/cultivar-arandanos.webp',
  'limon-tahiti':       '/images/diario/limon-tahiti.webp',
  'riego-suculentas':   '/images/diario/riego-suculentas.webp',
  'fertilizar-frutales':'/images/diario/fertilizar-frutales.webp',
};

interface Props {
  params: { slug: string };
}

export const revalidate = 300;

export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = ARTICLES.find((a) => a.slug === params.slug);
  if (!article) return {};
  const url = `${baseUrl()}/diario/${params.slug}`;
  return {
    title: article.title,
    description: article.excerpt,
    alternates: { canonical: `/diario/${params.slug}` },
    openGraph: { title: article.title, description: article.excerpt, url, type: 'article' },
  };
}

const H2 = { fontFamily: 'var(--font-display)', fontSize: 'clamp(26px, 3.6vw, 40px)', color: 'var(--fg)', margin: '44px 0 16px', fontStyle: 'italic' } as const;

export default async function ArticlePage({ params }: Props) {
  const article = ARTICLES.find((a) => a.slug === params.slug);
  if (!article) notFound();

  const related = ARTICLES.filter((a) => a.slug !== params.slug).slice(0, 2);
  const productos = (await Promise.all((article.productos ?? []).map((id) => getProductById(id)))).filter(
    (p): p is NonNullable<typeof p> => Boolean(p) && (p as { activo?: boolean }).activo !== false
  );

  const base = baseUrl();
  const url = `${base}/diario/${article.slug}`;
  const datosEstructurados: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description: article.excerpt,
      inLanguage: 'es-CO',
      mainEntityOfPage: url,
      ...(article.fecha ? { datePublished: article.fecha, dateModified: article.fecha } : {}),
      author: { '@type': 'Organization', name: 'Vivero Verde Suculento', url: base },
      publisher: { '@type': 'Organization', name: 'Vivero Verde Suculento', url: base },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: base },
        { '@type': 'ListItem', position: 2, name: 'Diario', item: `${base}/diario` },
        { '@type': 'ListItem', position: 3, name: article.title, item: url },
      ],
    },
  ];
  if (article.faqs?.length) {
    datosEstructurados.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: article.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }

  return (
    <div className="page-section" style={{ paddingTop: 120 }}>
      {datosEstructurados.map((ld, i) => (
        // eslint-disable-next-line react/no-danger
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ))}
      <div className="container" style={{ maxWidth: 800 }}>
        {/* Breadcrumb */}
        <nav style={{ marginBottom: 48, display: 'flex', gap: 8, alignItems: 'center' }}>
          <Link href="/diario" style={{ color: 'var(--fg-dim)', fontSize: 13, fontFamily: 'var(--font-mono)' }}>Diario</Link>
          <span style={{ color: 'var(--fg-mute)' }}>/</span>
          <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)', color: 'var(--fg-dim)' }}>{article.category}</span>
        </nav>

        {/* Header */}
        <header style={{ marginBottom: 56 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 24 }}>
            <span className="chip">{article.category}</span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)' }}>{article.minutes} MIN LECTURA</span>
          </div>
          <h1 className="display" style={{ fontSize: 'clamp(36px, 5.4vw, 72px)', lineHeight: 1.05, letterSpacing: '-0.025em', marginBottom: 24 }}>
            {article.title}
          </h1>
          <p style={{ fontSize: 20, color: 'var(--fg-dim)', lineHeight: 1.55, fontStyle: 'italic', fontFamily: 'var(--font-display)' }}>
            {article.excerpt}
          </p>
        </header>

        {/* Hero image */}
        <div style={{
          height: 440,
          backgroundColor: article.image,
          backgroundImage: ARTICLE_PHOTOS[article.slug]
            ? `url(${ARTICLE_PHOTOS[article.slug]})`
            : 'radial-gradient(circle at 70% 30%, rgba(255,255,255,0.15), transparent 50%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderRadius: 'var(--radius-lg)',
          marginBottom: 64,
        }} />

        {/* Article body */}
        <div style={{ fontSize: 17, lineHeight: 1.75, color: 'var(--fg-dim)', paddingBottom: 48, borderBottom: '1px solid var(--border)' }}>
          {(article.body ?? '').split('\n').map((para, i) => (
            para.trim() ? <p key={i} style={{ marginBottom: 24 }}>{para}</p> : null
          ))}

          {article.secciones?.map((s) => (
            <section key={s.h2}>
              <h2 style={H2}>{s.h2}</h2>
              {s.p.map((texto, i) => <p key={i} style={{ marginBottom: 20 }}>{texto}</p>)}
            </section>
          ))}

          {productos.length > 0 && (
            <section>
              <h2 style={H2}>Plantas y productos de esta guía</h2>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
                {productos.map((p) => (
                  <li key={p.id}>
                    <Link href={`/producto/${p.id}`} style={{ color: 'var(--accent)', fontWeight: 600 }}>{tituloSeo(p)}</Link>
                    <span style={{ color: 'var(--fg-mute)' }}> · {formatCOP(p.price)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {article.faqs && article.faqs.length > 0 && (
            <section>
              <h2 style={H2}>Preguntas frecuentes</h2>
              <dl style={{ display: 'grid', gap: 18, margin: 0 }}>
                {article.faqs.map((f) => (
                  <div key={f.q}>
                    <dt style={{ fontWeight: 600, color: 'var(--fg)', marginBottom: 4 }}>{f.q}</dt>
                    <dd style={{ margin: 0 }}>{f.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        {/* Author / CTA */}
        <div style={{ padding: '48px 0', display: 'flex', gap: 20, alignItems: 'flex-start', borderBottom: '1px solid var(--border)' }}>
          <div style={{ width: 56, height: 56, background: 'var(--accent)', borderRadius: '50% 0 50% 50%', transform: 'rotate(45deg)', flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Equipo de Vivero Verde Suculento</div>
            <p style={{ color: 'var(--fg-dim)', fontSize: 14, lineHeight: 1.6, margin: 0 }}>
              ¿Tienes preguntas sobre este tema o no sabes qué planta elegir para tu clima?{' '}
              <a href={CONTACTO.whatsappUrl} style={{ color: 'var(--accent)' }} target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a>.
            </p>
          </div>
        </div>

        {/* Back link */}
        <div style={{ paddingTop: 48, marginBottom: 80 }}>
          <Link href="/diario" className="btn btn-ghost">
            ← Volver al diario
          </Link>
        </div>
      </div>

      {/* Related articles */}
      {related.length > 0 && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 64, paddingBottom: 80 }}>
          <div className="container">
            <div className="eyebrow" style={{ marginBottom: 16 }}>SEGUIR LEYENDO</div>
            <h2 className="display" style={{ fontSize: 'clamp(36px, 5vw, 64px)', marginBottom: 40 }}>
              Más artículos<em style={{ color: 'var(--accent)' }}>.</em>
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 24 }}>
              {related.map((a) => (
                <Link key={a.slug} href={`/diario/${a.slug}`} className="article-card">
                  <div className="article-card-img" style={{ backgroundColor: a.image }} />
                  <div className="article-card-body">
                    <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', letterSpacing: '0.1em', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{a.category.toUpperCase()}</span>
                      <span>{a.minutes} MIN</span>
                    </div>
                    <h3 className="article-card-title">{a.title}</h3>
                    <p style={{ color: 'var(--fg-dim)', fontSize: 14, lineHeight: 1.6, marginTop: 10 }}>{a.excerpt}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
