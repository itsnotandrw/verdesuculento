import { MetadataRoute } from 'next';
import { CATEGORIES, ARTICLES } from '@/data/catalog';
import { SEO_CATEGORIAS } from '@/data/seo-categorias';
import { getAllProducts } from '@/lib/catalog/store';
import { env } from '@/lib/env';

// Antes hardcodeado a 'https://verde.co' — con el dominio real ya comprado,
// sale de la misma variable que usa el resto del código (NEXT_PUBLIC_SITE_URL),
// así que cambiar de dominio no implica tocar este archivo.
const BASE_URL = env.siteUrl.replace(/\/$/, '');

// Se renueva cada hora: un producto que se oculta o se borra en el admin sale del sitemap sin esperar otro despliegue.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getAllProducts();
  const staticPages = [
    { url: BASE_URL, changeFrequency: 'weekly' as const, priority: 1 },
    { url: `${BASE_URL}/diario`, changeFrequency: 'weekly' as const, priority: 0.7 },
    { url: `${BASE_URL}/nosotros`, changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${BASE_URL}/asesoria`, changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${BASE_URL}/privacidad`, changeFrequency: 'yearly' as const, priority: 0.2 },
  ];

  // Las categorías marcadas «noindex» (casi vacías) no van en el sitemap.
  const categoryPages = CATEGORIES.filter((cat) => !SEO_CATEGORIAS[cat.id]?.noindex).map((cat) => ({
    url: `${BASE_URL}/catalogo/${cat.id}`,
    changeFrequency: 'weekly' as const,
    priority: 0.9,
  }));

  const productPages = catalog.map((product) => ({
    url: `${BASE_URL}/producto/${product.id}`,
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  const articlePages = ARTICLES.map((article) => ({
    url: `${BASE_URL}/diario/${article.slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  return [...staticPages, ...categoryPages, ...productPages, ...articlePages];
}
