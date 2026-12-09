import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CATEGORIES } from '@/data/catalog';
import { getProductById, getRelatedProducts, getCrossSellProducts } from '@/lib/catalog/store';
import { SOCIAL_PROOF } from '@/data/socialProof';
import { env } from '@/lib/env';
import { obtenerStock } from '@/lib/inventario';
import ProductContent from './ProductContent';
import { campanasVigentes } from '@/lib/promo-servidor';
import { precioProducto } from '@/lib/promo-precios';
import { urlCompartir } from '@/lib/image-loader';
import type { Product } from '@/types';
import { tituloSeo, descripcionSeo, nombreCorto, preguntasSeo } from '@/lib/seo-producto';
import Link from 'next/link';

// Se genera al primer pedido y se guarda 60 s; al guardar en el admin se renueva al instante (lib/refrescar.ts).
// Sin esto cada visita a una ficha volvía a leer todo el catálogo y a armar la página.
export const revalidate = 60;
export async function generateStaticParams() {
  return [];
}

interface Props {
  params: { id: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProductById(params.id);
  if (!product) return {};
  const base = env.siteUrl.replace(/\/$/, '');
  // Título y descripción pensados para lo que la gente busca (nombre común + científico), no el nombre suelto del catálogo.
  const titulo = tituloSeo(product);
  const descripcion = descripcionSeo(product);
  const foto = product.images[0] ? urlCompartir(product.images[0]) : undefined;
  const url = `${base}/producto/${product.id}`;
  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: url },
    openGraph: { title: titulo, description: descripcion, url, type: 'website', ...(foto ? { images: [{ url: foto.startsWith('http') ? foto : `${base}${foto}` }] } : {}) },
    twitter: { card: 'summary_large_image', title: titulo, description: descripcion },
  };
}

/**
 * Product + BreadcrumbList (schema.org). Ninguno de los dos existía antes —
 * es justo el hueco de SEO que el proyecto de referencia (tdrobotica) tiene
 * documentado como pendiente propio, así que se hace bien acá desde el
 * arranque en vez de repetirlo.
 */
function jsonLd(product: Product, precioVigente: number, agotado: boolean) {
  const baseUrl = env.siteUrl.replace(/\/$/, '');
  const categoria = CATEGORIES.find((c) => c.id === product.category);
  const social = SOCIAL_PROOF[product.id];
  const url = `${baseUrl}/producto/${product.id}`;

  const productLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: tituloSeo(product),
    description: product.description,
    sku: product.id,
    // Las fotos ya vienen en URL absoluta desde el catálogo (scraping de ML);
    // si algún día hay una relativa, esto la resuelve igual.
    image: product.images.map((img) => { const u = urlCompartir(img); return u.startsWith('http') ? u : `${baseUrl}${u}`; }),
    url,
    brand: { '@type': 'Brand', name: 'Vivero Verde Suculento' },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'COP',
      price: String(precioVigente),
      // Sin stock por unidad en el catálogo hoy (es estático, sin inventario
      // en tiempo real) — InStock es la representación honesta mientras el
      // producto siga publicado; si en el futuro hay control de inventario,
      // este campo es el primero que debe volverse dinámico.
      availability: agotado ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      seller: { '@type': 'Organization', name: 'Vivero Verde Suculento' },
      shippingDetails: { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CO' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' } } },
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  // Sin inventar calificaciones: solo se agrega si de verdad hay reseñas
  // (vienen de Mercado Libre, ver data/socialProof.ts). Un aggregateRating
  // falso es exactamente el tipo de cosa que Google penaliza en rich results.
  if (social?.rating != null && social.reviewCount > 0) {
    productLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: social.rating,
      reviewCount: social.reviewCount,
    };
  }

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: baseUrl },
      ...(categoria
        ? [{ '@type': 'ListItem', position: 2, name: categoria.name, item: `${baseUrl}/catalogo/${categoria.id}` }]
        : []),
      { '@type': 'ListItem', position: categoria ? 3 : 2, name: product.name, item: url },
    ],
  };

  const preguntas = preguntasSeo(product);
  const faqLd = preguntas.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: preguntas.map((q) => ({ '@type': 'Question', name: q.pregunta, acceptedAnswer: { '@type': 'Answer', text: q.respuesta } })),
      }
    : null;

  return [productLd, breadcrumbLd, ...(faqLd ? [faqLd] : [])];
}

/**
 * Texto visible (renderizado en el servidor) con las preguntas que la gente busca antes de comprar. Las respuestas salen
 * de los datos reales de la ficha, y son las mismas que van en los datos estructurados (FAQPage).
 */
function SeccionCultivo({ product }: { product: Product }) {
  const preguntas = preguntasSeo(product);
  if (preguntas.length === 0) return null;
  const categoria = CATEGORIES.find((c) => c.id === product.category);
  return (
    <section className="page-section" style={{ paddingTop: 0 }} aria-labelledby="cultivo-titulo">
      <div className="container" style={{ maxWidth: 860 }}>
        <div className="eyebrow">PREGUNTAS FRECUENTES</div>
        <h2 id="cultivo-titulo" className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', margin: '8px 0 24px' }}>
          Todo sobre {nombreCorto(product)}<em style={{ color: 'var(--accent)' }}>.</em>
        </h2>
        <dl style={{ display: 'grid', gap: 20, margin: 0 }}>
          {preguntas.map((q) => (
            <div key={q.pregunta}>
              <dt style={{ fontWeight: 600, marginBottom: 4 }}>{q.pregunta}</dt>
              <dd style={{ margin: 0, color: 'var(--fg-dim)', lineHeight: 1.65 }}>{q.respuesta}</dd>
            </div>
          ))}
        </dl>
        {categoria && (
          <p style={{ marginTop: 28, color: 'var(--fg-dim)', fontSize: 15 }}>
            Mira más plantas en <Link href={`/catalogo/${categoria.id}`} style={{ color: 'var(--accent)' }}>{categoria.name}</Link> o lee nuestras{' '}
            <Link href="/diario" style={{ color: 'var(--accent)' }}>guías de cultivo</Link>.
          </p>
        )}
      </div>
    </section>
  );
}

export default async function ProductPage({ params }: Props) {
  const product = await getProductById(params.id);
  if (!product) notFound();

  // Calculado acá (servidor) y pasado como prop en vez de que ProductContent
  // (cliente) importe el catálogo directo — el catálogo ahora puede vivir en
  // Redis, y un componente cliente no puede leer ahí.
  const stock = await obtenerStock(product.id).catch(() => null);
  const [related, crossSell, campanas] = await Promise.all([
    getRelatedProducts(product, 3),
    getCrossSellProducts(product),
    campanasVigentes(),
  ]);

  return (
    <>
      {jsonLd(product, precioProducto(product, 1, campanas).unit, stock !== null && stock <= 0).map((ld, i) => (
        <script
          key={i}
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }}
        />
      ))}
      <ProductContent product={product} related={related} crossSell={crossSell} tituloH1={tituloSeo(product)} />
      <SeccionCultivo product={product} />
    </>
  );
}
