import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { CATEGORIES, CATEGORY_PHOTOS, ARTICLES, formatCOP } from '@/data/catalog';
import { SEO_CATEGORIAS } from '@/data/seo-categorias';
import { getAllProducts } from '@/lib/catalog/store';
import ProductCard from '@/components/ProductCard';
import ProductShape from '@/components/ProductShape';
import Reveal from '@/components/Reveal';
import NewsletterForm from '@/components/NewsletterForm';
import HorizontalScrollerClient from '@/components/HorizontalScrollerClient';
import CountUp from '@/components/CountUp';
import BlurText from '@/components/BlurText';
import ShopTheLook from '@/components/ShopTheLook';
import PromoHero from '@/components/PromoHero';
import { getPromoConfig } from '@/lib/promotions-store';
import { esCuponPublico, vigente } from '@/lib/promotions';
import WhyBuySection from '@/components/WhyBuySection';
import { DESTACADOS_IDS } from '@/data/destacados';
import ReviewsGallery, { type ReviewItem } from '@/components/ReviewsGallery';
import { RESENAS } from '@/data/resenas';
import { RATINGS } from '@/data/ratings';
import type { Product } from '@/types';
import BotonCatalogo from '@/components/BotonCatalogo';

export const metadata: Metadata = {
  title: { absolute: 'Vivero Verde Suculento: plantas frutales, frutales exóticos y suculentas en Colombia' },
  alternates: { canonical: '/' },
  description: 'Compra plantas frutales de clima cálido y frío, frutales exóticos (granado, rambután, mangostino), arándanos, cítricos y suculentas. Envío a toda Colombia con garantía de plantas vivas.',
};

export const revalidate = 60;

// Relleno vertical entre secciones: lo mínimo que deja respirar.
const PAD = 'clamp(16px, 2vw, 28px)';

// Secciones ocultas a pedido del cliente (código conservado).
const SHOW_HIDDEN = false;

export default async function HomePage() {
  const products = await getAllProducts();
  const config = await getPromoConfig();
  // Solo los productos que usan las imágenes interactivas activas, y solo con lo necesario (no el catálogo completo)
  const looksActivos = config.looks.filter((l) => l.active);
  const idsLooks = new Set(looksActivos.flatMap((l) => l.spots.map((s) => s.productId)));
  const productosDeLooks = products
    .filter((p) => idsLooks.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, price: p.price, category: p.category, images: p.images.slice(0, 1) }));
  const promotions = config.promotions.filter((p) => vigente(p));
  const promoCoupons = promotions.length > 0 ? config.coupons.filter((c) => vigente(c) && esCuponPublico(c)) : [];
  // Destacados: uno por categoría (el más vendido). Ver data/destacados.ts.
  const featured = DESTACADOS_IDS.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => Boolean(p));

  // Reseñas reales de compradores (Mercado Libre) con su foto; solo de productos que siguen visibles.
  const reseñas: ReviewItem[] = RESENAS.flatMap((r) => {
    const p = products.find((x) => x.id === r.productId);
    if (!p) return [];
    const fecha = new Date(r.fecha).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return [{ id: r.id, productId: p.id, productName: p.name, rating: r.rating, contenido: r.contenido, fecha, foto: r.foto }];
  });
  const plantasVendidas = Math.floor(Object.values(RATINGS).reduce((s, x) => s + (x.soldCount ?? 0), 0) / 100) * 100;

  return (
    <main>
      {/* ── HERO ─────────────────────────────────────── */}
      {/* Con promociones vigentes se oculta el hero principal y se muestran ellas. */}
      {promotions.length > 0 ? <PromoHero promotions={promotions} coupons={promoCoupons} /> : <HeroSection />}

      {/* En celular: categorías a un toque, sin bajar toda la portada. */}
      <CategoriasRapidas products={products} />

      {/* ── MARQUEE ──────────────────────────────────── */}
      <Cinta className="solo-pc" />

      {/* ── FEATURED PRODUCTS ────────────────────────── */}
      <section id="destacados" className="sec-destacados" style={{ padding: `${PAD} 0` }}>
        <div className="container">
          <div className="destacados-titulo" style={{ marginBottom: 28 }}>
            <div className="eyebrow" style={{ marginBottom: 12 }}>SELECCIÓN DEL VIVERO</div>
            <h2 className="display" style={{ fontSize: 'clamp(40px, 6vw, 88px)' }}>
              Productos <em style={{ fontStyle: 'italic', color: 'var(--accent)' }}>destacados.</em>
            </h2>
          </div>
          <Reveal stagger className="feat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 20 }}>
            {featured.map((p, i) => (
              <ProductCard key={p.id} product={p} eager={i < 2} sizes="(max-width: 760px) 47vw, 25vw" />
            ))}
          </Reveal>
          <p className="feat-hint" aria-hidden="true">Desliza para ver más →</p>
        </div>
      </section>

      <Cinta className="solo-celular" />

      {/* OCULTO: cambiar SHOW_HIDDEN a true para volver a mostrar */}
      {SHOW_HIDDEN && (
<>
      {/* ── EDITORIAL — Del campo a tu cultivo ──────── */}
      <section className="editorial-immersive" style={{ padding: '120px 0' }}>
        <div className="editorial-immersive-overlay" />
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 64, alignItems: 'center' }} className="editorial-grid">
            {/* Foto real del vivero */}
            <Reveal>
              <div style={{
                aspectRatio: '4/5',
                borderRadius: 'var(--radius-lg)',
                position: 'relative', overflow: 'hidden',
              }}>
                <Image
                  src="https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=800&q=85"
                  alt="Vivero Verde Suculento en Soacha, Cundinamarca"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  style={{ objectFit: 'cover' }}
                  loading="lazy"
                />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, rgba(0,0,0,0.15) 50%, transparent 100%)' }} />
                <div style={{ position: 'absolute', bottom: 28, left: 28, right: 28 }}>
                  <div className="eyebrow" style={{ color: 'rgba(255,255,255,0.55)', marginBottom: 6 }}>VIVERO · SOACHA</div>
                  <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>Soacha, Cundinamarca, Colombia</p>
                </div>
              </div>
            </Reveal>
            <Reveal>
              <div className="eyebrow" style={{ marginBottom: 20, color: 'var(--fg-dim)' }}>DEL CAMPO A TU CULTIVO</div>
              <h2 className="display" style={{ fontSize: 'clamp(40px, 5vw, 78px)', marginBottom: 28, letterSpacing: '-0.02em' }}>
                No vendemos plántulas.<br />
                Vendemos <em style={{ color: 'var(--accent)' }}>cosechas.</em>
              </h2>
              <p style={{ color: 'var(--fg-dim)', fontSize: 17, lineHeight: 1.7, maxWidth: 480, marginBottom: 36 }}>
                Cada variedad la seleccionamos en viveros especializados de Antioquia, Cundinamarca y el Eje Cafetero. Trabajamos con propagadores certificados, no con semilla genérica.
              </p>
              <div style={{ display: 'flex', gap: 40, marginBottom: 40, paddingTop: 28, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                {[
                  { to: 21, suffix: '', label: 'variedades curadas' },
                  { to: 12, suffix: '', label: 'meses de cultivo promedio' },
                  { to: 100, suffix: '%', label: 'garantía de llegada' },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="display" style={{ fontSize: 'clamp(32px, 4vw, 52px)', color: 'var(--accent)', lineHeight: 1 }}>
                      <CountUp to={s.to} suffix={s.suffix} />
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', marginTop: 6, letterSpacing: '0.08em' }}>{s.label.toUpperCase()}</div>
                  </div>
                ))}
              </div>
              <BotonCatalogo className="btn btn-primary">Explorar catálogo <span className="btn-arrow">→</span></BotonCatalogo>
            </Reveal>
          </div>
        </div>
        <style dangerouslySetInnerHTML={{ __html: `@media (max-width: 760px) { .editorial-grid { grid-template-columns: 1fr !important; } }` }} />
      </section>

</>
      )}

      {/* ── IMAGEN INTERACTIVA (frutales clima cálido) ── */}

      <ShopTheLook products={productosDeLooks} looks={looksActivos} />


      {/* ── HORIZONTAL CATEGORY SCROLL ───────────────── */}
      <section id="categorias" style={{ padding: `${PAD} 0`, scrollMarginTop: 80 }}>
        <div className="container" style={{ marginBottom: 24 }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>{categoriasVisibles(products).length} FAMILIAS</div>
          <h2 className="display" style={{ fontSize: 'clamp(40px, 6vw, 88px)', maxWidth: 1100 }}>
            Categorías <em style={{ fontStyle: 'italic', color: 'var(--accent)' }}>destacadas.</em>
          </h2>
        </div>
        <HorizontalScroller products={products} />
      </section>

      {/* OCULTO: cambiar SHOW_HIDDEN a true para volver a mostrar */}
      {SHOW_HIDDEN && (
<>
      {/* ── PARALLAX SHOWCASE ────────────────────────── */}
      <section style={{ padding: '120px 0', position: 'relative', overflow: 'hidden' }}>
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 60, alignItems: 'center' }}
            className="parallax-grid" data-parallax-section>
            <Reveal>
              <div className="eyebrow" style={{ marginBottom: 16 }}>EL ARÁNDANO COLOMBIANO</div>
              <h2 className="display" style={{ fontSize: 'clamp(48px, 6vw, 92px)', marginBottom: 24, letterSpacing: '-0.02em' }}>
                Producción <em style={{ color: 'var(--accent)' }}>en altura.</em><br />
                Cosecha en 12 meses.
              </h2>
              <p style={{ color: 'var(--fg-dim)', fontSize: 17, lineHeight: 1.6, maxWidth: 480, marginBottom: 32 }}>
                Variedades Biloxi, Emerald y Sharpblue, aclimatadas al trópico de altura colombiano entre los 1.800 y 2.800 msnm.
              </p>
              <Link href="/producto/br-01" className="btn btn-primary">
                Conocer arándano <span className="btn-arrow">→</span>
              </Link>
            </Reveal>
            <div style={{
              aspectRatio: '4/5',
              background: 'var(--parallax-card-bg)',
              borderRadius: 'var(--radius-lg)',
              display: 'grid', placeItems: 'center',
              position: 'relative', overflow: 'hidden',
            }}>
              <div className="product-shape cluster" style={{ ['--shape-color' as string]: '#3a4a8a', width: '65%' }} />
              <div style={{ position: 'absolute', bottom: 24, left: 24, right: 24, display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--fg-dim)', letterSpacing: '0.1em' }}>
                <span>ARÁNDANO / BILOXI</span>
                <span>{formatCOP(45000)}</span>
              </div>
            </div>
          </div>
        </div>
        <style dangerouslySetInnerHTML={{ __html: `@media (max-width: 760px) { .parallax-grid { grid-template-columns: 1fr !important; } }` }} />
      </section>

</>
      )}

      {/* OCULTO: cambiar SHOW_HIDDEN a true para volver a mostrar */}
      {SHOW_HIDDEN && (
<>
      {/* ── EDITORIAL — Cultiva en Colombia ──────────── */}
      <section style={{ padding: '100px 0', borderTop: '1px solid var(--border)' }}>
        <div className="container">
          <Reveal>
            <div className="eyebrow" style={{ marginBottom: 14 }}>CULTIVA EN COLOMBIA</div>
            <h2 className="display" style={{ fontSize: 'clamp(44px, 6vw, 100px)', maxWidth: 1000, letterSpacing: '-0.025em' }}>
              Un agrónomo responde<br />
              <em style={{ color: 'var(--accent)' }}>cada planta que vendemos.</em>
            </h2>
          </Reveal>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0, marginTop: 64, borderTop: '1px solid var(--border)' }} className="agro-stats-grid">
            {[
              { real: true, n: '', to: 92, suffix: '%', separator: false, unit: 'calificación positiva', sub: 'Reputación real en Mercado Libre' },
              { real: false, n: '6', to: 0, suffix: '', separator: false, unit: 'meses', sub: 'De asesoría agronómica incluida gratis' },
              { real: false, n: '< 24h', to: 0, suffix: '', separator: false, unit: 'respuesta', sub: 'WhatsApp o correo, siempre humano' },
            ].map((s, i) => (
              <Reveal key={i}>
                <div style={{ padding: '48px 0 48px', paddingRight: i < 2 ? 48 : 0, paddingLeft: i > 0 ? 48 : 0, borderRight: i < 2 ? '1px solid var(--border)' : 'none' }} className={`agro-stat-${i}`}>
                  <div className="display" style={{ fontSize: 'clamp(60px, 7vw, 100px)', color: 'var(--accent)', lineHeight: 1, letterSpacing: '-0.03em' }}>
                    {s.real ? <CountUp to={s.to} suffix={s.suffix} separator={s.separator} /> : s.n}
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 4, marginBottom: 10 }}>{s.unit}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--fg-dim)', lineHeight: 1.5 }}>{s.sub.toUpperCase()}</div>
                </div>
              </Reveal>
            ))}
          </div>
          <div style={{ marginTop: 48 }}>
            <Link href="/asesoria" className="btn btn-primary">Hablar con un agrónomo <span className="btn-arrow">→</span></Link>
          </div>
        </div>
        <style dangerouslySetInnerHTML={{ __html: `@media (max-width: 760px) { .agro-stats-grid { grid-template-columns: 1fr !important; } .agro-stat-0, .agro-stat-1 { border-right: none !important; border-bottom: 1px solid var(--border) !important; padding-right: 0 !important; padding-left: 0 !important; } }` }} />
      </section>

      {/* ── BLOG TEASER ──────────────────────────────── */}
      <section style={{ padding: '120px 0', borderTop: '1px solid var(--border)' }}>
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 56, flexWrap: 'wrap', gap: 24 }}>
            <div>
              <div className="eyebrow" style={{ marginBottom: 16 }}>DIARIO</div>
              <h2 className="display" style={{ fontSize: 'clamp(40px, 6vw, 88px)', letterSpacing: '-0.02em' }}>
                Aprende <em style={{ color: 'var(--accent)' }}>a cultivar.</em>
              </h2>
            </div>
            <Link href="/diario" className="btn btn-ghost">
              Ver diario completo <span className="btn-arrow">→</span>
            </Link>
          </div>
          <Reveal stagger style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
            {ARTICLES.slice(0, 3).map((a) => (
              <Link key={a.slug} href={`/diario/${a.slug}`} className="article-card">
                <div
                  className="article-card-img"
                  style={{
                    backgroundColor: a.image,
                    backgroundImage: ARTICLE_PHOTOS[a.slug] ? `url(${ARTICLE_PHOTOS[a.slug]})` : undefined,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
                <div className="article-card-body">
                  <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', letterSpacing: '0.1em', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{a.category.toUpperCase()}</span>
                    <span>{a.minutes} MIN</span>
                  </div>
                  <h3 className="article-card-title">{a.title}</h3>
                </div>
              </Link>
            ))}
          </Reveal>
        </div>
      </section>

      {/* ── NEWSLETTER ───────────────────────────────── */}
      <section style={{ padding: '120px 0', borderTop: '1px solid var(--border)', textAlign: 'center' }}>
        <div className="container">
          <Reveal>
            <div className="eyebrow" style={{ marginBottom: 20 }}>BOLETÍN AGRONÓMICO</div>
            <h2 className="display" style={{ fontSize: 'clamp(40px, 6vw, 88px)', maxWidth: 900, margin: '0 auto 28px', letterSpacing: '-0.02em' }}>
              Consejos de cultivo. <em style={{ color: 'var(--accent)' }}>Una vez al mes.</em>
            </h2>
            <p style={{ color: 'var(--fg-dim)', maxWidth: 480, margin: '0 auto 32px' }}>
              Guías estacionales, nuevas variedades en el vivero y descuentos exclusivos para suscriptores.
            </p>
            <NewsletterForm />
          </Reveal>
        </div>
      </section>
</>
      )}


      {/* ── CLIENTES REALES: reseñas con foto, galería acordeón ── */}
      {reseñas.length >= 3 && (
        <section style={{ padding: `${PAD} 0` }} aria-labelledby="resenas-titulo">
          <div className="container">
            <div style={{ marginBottom: 28, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <div>
                <div className="eyebrow" style={{ marginBottom: 12 }}>LO QUE DICEN NUESTROS CLIENTES</div>
                <h2 id="resenas-titulo" className="display" style={{ fontSize: 'clamp(40px, 6vw, 88px)' }}>
                  Confianza <em style={{ fontStyle: 'italic', color: 'var(--accent)' }}>cultivada.</em>
                </h2>
              </div>
              <p style={{ maxWidth: 380, color: 'var(--fg-mute)', fontSize: 15, lineHeight: 1.5 }}>
                Reseñas y fotos que nuestros compradores publicaron en Mercado Libre, sin editar.
                {plantasVendidas > 0 && <> Más de <b style={{ color: 'var(--fg)' }}>{plantasVendidas.toLocaleString('es-CO')}</b> plantas vendidas.</>}
              </p>
            </div>
            <ReviewsGallery items={reseñas} />
            <p className="mono" style={{ marginTop: 14, fontSize: 11, letterSpacing: '0.06em', color: 'var(--fg-mute)' }}>
              Pasa el mouse sobre cada foto (o tócala en el celular) para leer la reseña de cada comprador.
            </p>
          </div>
        </section>
      )}

      {/* ── POR QUÉ COMPRAR CON NOSOTROS (mensaje final) ── */}
      <WhyBuySection />

      {/* ── TEXTO PARA BUSCADORES: qué vendemos, con enlaces a cada categoría ── */}
      <section className="page-section" aria-labelledby="inicio-seo-titulo" style={{ paddingTop: 0 }}>
        <div className="container" style={{ maxWidth: 900 }}>
          <h2 id="inicio-seo-titulo" className="display" style={{ fontSize: 'clamp(26px, 3.6vw, 40px)', marginBottom: 16 }}>
            Plantas frutales, exóticas y suculentas con envío a toda Colombia<em style={{ color: 'var(--accent)' }}>.</em>
          </h2>
          <p style={{ color: 'var(--fg-dim)', lineHeight: 1.75, fontSize: 16, marginBottom: 16 }}>
            Somos un vivero colombiano en Soacha, Cundinamarca. Vendemos plantas listas para sembrar: árboles frutales de clima cálido y de clima frío,
            frutales exóticos como el granado, el rambután o el mangostino, berries como el arándano y la frambuesa, cítricos, suculentas, cactus y los insumos para cultivarlos.
            Cada ficha trae el nombre común y científico, la altura sobre el nivel del mar donde se da y el cuidado que necesita.
          </p>
          <p style={{ color: 'var(--fg-dim)', lineHeight: 1.9, fontSize: 15 }}>
            <strong style={{ color: 'var(--fg)' }}>Explora por categoría:</strong>{' '}
            {CATEGORIES.filter((c) => SEO_CATEGORIAS[c.id] && !SEO_CATEGORIAS[c.id].noindex).map((c, i) => (
              <span key={c.id}>
                {i > 0 && ' · '}
                <Link href={`/catalogo/${c.id}`} style={{ color: 'var(--accent)' }}>{SEO_CATEGORIAS[c.id].h1}</Link>
              </span>
            ))}
            {' · '}
            <Link href="/diario" style={{ color: 'var(--accent)' }}>Guías de cultivo</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

function FloatingBotanicals() {
  const leaves = [
    { top: '12%', left: '7%',  w: 72,  h: 92,  rot: '35deg',  delay: '0s',    dur: '7.5s', opacity: '0.13' },
    { top: '68%', left: 'auto', right: '7%', w: 52, h: 68, rot: '-25deg', delay: '1.4s', dur: '9.2s', opacity: '0.10' },
    { top: '38%', left: '3%',  w: 42,  h: 56,  rot: '-15deg', delay: '2.8s', dur: '11s',  opacity: '0.08' },
    { top: '18%', left: 'auto', right: '4%', w: 64, h: 84, rot: '48deg',  delay: '0.7s', dur: '8.4s', opacity: '0.11' },
    { top: '78%', left: '14%', w: 36,  h: 48,  rot: '-40deg', delay: '2.1s', dur: '10.5s',opacity: '0.09' },
    { top: '52%', left: 'auto', right: '13%', w: 46, h: 60, rot: '22deg', delay: '3.6s', dur: '12s',  opacity: '0.08' },
  ] as const;
  return (
    <>
      {leaves.map((l, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="hero-botanical"
          style={{
            top: l.top,
            left: 'left' in l && l.left !== 'auto' ? l.left : undefined,
            right: 'right' in l ? l.right : undefined,
            width: l.w,
            height: l.h,
            ['--leaf-rot' as string]: l.rot,
            ['--leaf-delay' as string]: l.delay,
            ['--leaf-dur' as string]: l.dur,
            ['--leaf-opacity' as string]: l.opacity,
          }}
        />
      ))}
    </>
  );
}

const ARTICLE_PHOTOS: Record<string, string> = {
  'cultivar-arandanos': 'https://images.unsplash.com/photo-1498557850523-fd3d118b962e?auto=format&fit=crop&w=800&q=80',
  'limon-tahiti':       'https://images.unsplash.com/photo-1590502160462-58b41354f588?auto=format&fit=crop&w=800&q=80',
  'riego-suculentas':   'https://images.unsplash.com/photo-1526397751294-331021109fbd?auto=format&fit=crop&w=800&q=80',
  'fertilizar-frutales':'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=800&q=80',
};

function HeroSection() {
  return (
    <section className="hero-inicio" style={{ position: 'relative', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
      {/* Foto de fondo con overlay */}
      <div className="hero-photo-bg">
        <Image
          src="https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1920&q=70"
          alt="Vivero Verde Suculento — plantas y cultivos"
          fill
          priority
          sizes="100vw"
          style={{ objectFit: 'cover' }}
        />
      </div>
      <FloatingBotanicals />
      <div className="container" style={{ position: 'relative', zIndex: 2, textAlign: 'center', pointerEvents: 'none' }}>
        <div className="eyebrow reveal in" style={{ marginBottom: 24 }}>COSECHA 2026 · SOACHA · CUNDINAMARCA</div>
        <BlurText
          text="Todo para tu cultivo en un solo lugar."
          className="display hero-heading"
          style={{ fontSize: 'clamp(52px, 8vw, 120px)', marginBottom: 28, letterSpacing: '-0.025em', lineHeight: 0.95, maxWidth: 1200, marginInline: 'auto', justifyContent: 'center' }}
          emphasizeLast={4}
          breakBeforeLast={4}
          emphasizeStyle={{ fontStyle: 'italic', color: 'var(--hero-em)' }}
        />
        <Reveal>
          <p className="hero-resumen solo-celular">Envío a toda Colombia · Garantía de planta viva</p>
          <p className="solo-pc" style={{ fontSize: 19, color: 'var(--fg-dim)', maxWidth: 580, margin: '0 auto 36px', lineHeight: 1.5 }}>
            Frutales, ornamentales, suculentas e insumos agrícolas seleccionados por agrónomos. Envío a toda Colombia con garantía de plantas vivas.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', pointerEvents: 'auto', flexWrap: 'wrap' }}>
            <a href="#destacados" className="btn btn-primary solo-celular">
              Ver productos <span className="btn-arrow">→</span>
            </a>
            <Link href="/#categorias" className="btn btn-primary solo-pc">
              Ver categorías <span className="btn-arrow">→</span>
            </Link>
            <Link href="/asesoria" className="btn btn-ghost solo-pc">Contactar asesor</Link>
          </div>
        </Reveal>
      </div>
      <div className="solo-pc" style={{ position: 'absolute', bottom: 36, left: 0, right: 0, display: 'flex', justifyContent: 'center', flexDirection: 'column', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
        <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', letterSpacing: '0.22em' }}>SCROLL</div>
        <div style={{ width: 1, height: 38, background: 'linear-gradient(to bottom, var(--fg-dim), transparent)' }} />
      </div>
    </section>
  );
}

const BENEFICIOS = ['Envío a toda Colombia', 'Garantía planta viva', 'Asesoría agronómica', 'Genética certificada', 'Empaque biodegradable'];

/** Cinta de beneficios en movimiento. */
function Cinta({ className }: { className: string }) {
  return (
    <div className={`marquee ${className}`} aria-label="Beneficios de Vivero Verde Suculento">
      <div className="marquee-track">
        {[...BENEFICIOS, ...BENEFICIOS].map((t, i) => (
          <span className="marquee-item" key={i}>
            {t}<span className="dot" />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Fila deslizable de categorías (solo celular). */
function CategoriasRapidas({ products }: { products: Product[] }) {
  return (
    <nav className="fila-deslizable cat-rapidas solo-celular" aria-label="Categorías">
      {categoriasVisibles(products).map((c) => (
        <Link key={c.id} href={`/catalogo/${c.id}`} className="chip">{c.name}</Link>
      ))}
    </nav>
  );
}

/** Solo las categorías que hoy tienen productos visibles. */
function categoriasVisibles(products: Product[]) {
  return CATEGORIES.filter((c) => products.some((p) => p.category === c.id));
}

function HorizontalScroller({ products }: { products: Product[] }) {
  return (
    <HorizontalScrollerClient>
      <div style={{ display: 'flex', gap: 20, padding: '0 32px', width: 'max-content' }}>
        {categoriasVisibles(products).map((cat, i) => {
          const product = products.find((p) => p.category === cat.id);
          const accent = i % 2 === 0 ? 'var(--accent)' : 'var(--accent-2)';
          return (
            <Link
              key={cat.id}
              href={`/catalogo/${cat.id}`}
              data-cursor-hover
              className="cat-card"
              style={{
                width: 340, height: 480,
                background: i % 2 === 0 ? 'var(--cat-card-a)' : 'var(--cat-card-b)',
                borderRadius: 'var(--radius-lg)',
                padding: 28,
                display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                position: 'relative', overflow: 'hidden',
                border: '1px solid var(--border)',
                textDecoration: 'none', color: 'inherit',
                transition: 'transform 0.5s var(--ease-out)',
              }}
            >
              {CATEGORY_PHOTOS[cat.id] && (
                <div
                  className="cat-card-photo"
                  style={{
                    backgroundImage: `url(${CATEGORY_PHOTOS[cat.id]})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
              )}
              <div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)', letterSpacing: '0.15em', marginBottom: 14 }}>
                  {String(i + 1).padStart(2, '0')} / {String(categoriasVisibles(products).length).padStart(2, '0')}
                </div>
                <h3 className="display" style={{ fontSize: 42, marginBottom: 10, letterSpacing: '-0.02em' }}>{cat.name}</h3>
                <p style={{ color: 'var(--fg-dim)', maxWidth: 240, lineHeight: 1.5 }}>{cat.blurb}</p>
              </div>
              <div style={{ flex: 1 }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--fg-dim)' }}>{products.filter((p) => p.category === cat.id).length} productos</span>
                <span style={{ width: 44, height: 44, borderRadius: '50%', background: accent, color: 'var(--accent-fg)', display: 'grid', placeItems: 'center', fontSize: 16 }}>→</span>
              </div>
            </Link>
          );
        })}
      </div>
    </HorizontalScrollerClient>
  );
}
