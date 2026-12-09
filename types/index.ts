export interface ProductColor {
  name: string;
  hex: string;
}

export interface ProductSpecs {
  clima: string;
  sol: string;
  riego: string;
  produccion: string;
  altura: string;
  dificultad: string;
}

/** Clima de una planta: cálido, o «frío a templado». Puede tener los dos. */
export type Clima = 'calido' | 'frio';

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  tagline: string;
  description: string;
  colors: ProductColor[];
  sizes: string[];
  badge?: string;
  accent?: string;
  specs: ProductSpecs;
  images: string[];
  /** false = oculto de listados y home, pero sigue siendo buscable por id (pedidos viejos, carritos abiertos). Ausente = activo. */
  activo?: boolean;
  /** Peso y medidas del paquete para cotizar el envío (las pide la transportadora). Si falta, se usa el dato de Mercado Libre. */
  logistica?: ProductLogistics;
  /** Altitud recomendada (metros sobre el nivel del mar): el ÚNICO dato de clima. Obligatoria al editar; de ahí salen el clima, los filtros y la recomendación por zona. */
  altitud?: { min: number; max: number };
}

export interface Category {
  id: string;
  name: string;
  count: number;
  blurb: string;
}

export interface Testimonial {
  name: string;
  role: string;
  text: string;
}

export interface Article {
  slug: string;
  title: string;
  category: string;
  minutes: number;
  excerpt: string;
  image: string;
  /** Introducción de la guía. */
  body?: string;
  /** Fecha de publicación (AAAA-MM-DD), para los datos estructurados. */
  fecha?: string;
  secciones?: Array<{ h2: string; p: string[] }>;
  faqs?: Array<{ q: string; a: string }>;
  /** Ids de productos del catálogo a los que enlaza la guía. */
  productos?: string[];
}

export interface CartItem {
  variantKey: string;
  product: Product;
  color: ProductColor;
  size: string;
  qty: number;
}

export type CategoryShape = 'fruit' | 'cluster' | 'leaf' | 'rosette' | 'seed' | 'bag';

export interface ProductReview {
  rating: number;
  titulo: string;
  contenido: string;
  fecha: string;
  likes: number;
}

export interface ProductQna {
  pregunta: string;
  respuesta: string;
}

export interface ProductRating {
  rating: number | null;
  reviewCount: number;
  soldCount: number;
  bestsellerRank: number | null;
}

/** Distribución de calificaciones en % sobre la muestra de reseñas disponible. */
export interface RatingBreakdown {
  stars: number;
  pct: number;
}

export interface SocialProof {
  rating: number | null;
  /** 'ml' = promedio oficial del listado; 'sample' = promedio de las reseñas que tenemos. */
  ratingSource: 'ml' | 'sample';
  reviewCount: number;
  soldCount: number;
  breakdown: RatingBreakdown[];
  reviews: ProductReview[];
  qna: ProductQna[];
  bestsellerRank: number | null;
}

export interface SellerStats {
  nickname: string;
  powerSellerStatus: string;
  medal: string;
  motto: string;
  /** Nivel del termómetro de reputación de ML: 1_red … 5_green. */
  level: string;
  points: number;
  positivePct: number;
  neutralPct: number;
  negativePct: number;
  totalTransactions: number;
  completedTransactions: number;
  canceledTransactions: number;
  sales60d: number;
  claimsRate: number;
  delayedRate: number;
  cancellationRate: number;
  followersLabel: string;
  profileUrl: string;
}

/** Peso y dimensiones del paquete declarados en Mercado Libre. Solo servidor. */
export interface ProductLogistics {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}
