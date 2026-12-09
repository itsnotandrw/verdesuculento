/**
 * Acceso tipado a la configuración. SOLO SERVIDOR (salvo lo marcado como público).
 *
 * Ninguna llave privada puede leerse desde un componente cliente: Next.js solo
 * expone al bundle del navegador las variables con prefijo `NEXT_PUBLIC_`.
 *
 * Todo tiene un valor por defecto razonable para que el proyecto arranque sin
 * `.env.local` — con el proveedor manual activo. Cuando lleguen las llaves de
 * Wompi y del agregador de envíos, basta llenar el `.env.local` (ver
 * `.env.example`) sin tocar una línea de código.
 */

import { CONTACTO } from '@/data/contacto';

function str(key: string, fallback = ''): string {
  return (process.env[key] ?? fallback).trim();
}

function num(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function bool(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (raw == null) return fallback;
  return ['1', 'true', 'si', 'sí', 'yes'].includes(raw.trim().toLowerCase());
}

const SEDE_ENVIOS = CONTACTO.sedes[0];

export const env = {
  /** URL pública del sitio. La usan los webhooks y los enlaces de seguimiento. */
  siteUrl: str('NEXT_PUBLIC_SITE_URL', 'http://localhost:3000'),

  // ------------------------------------------------------------------ pagos
  payments: {
    /** 'breb-manual' (activo hoy) | 'wompi' (cuando existan las llaves). */
    provider: str('PAYMENT_PROVIDER', 'breb-manual'),

    /** Minutos que un pedido sobrevive esperando el pago antes de expirar. */
    intentTtlMinutes: num('PAYMENT_TTL_MINUTES', 60 * 24),

    /** Datos de la llave Bre-B del negocio (flujo manual). */
    breb: {
      key: str('BREB_KEY', '@verdesuculento'),
      keyType: str('BREB_KEY_TYPE', 'Llave alfanumérica'),
      holder: str('BREB_HOLDER', 'Vivero Verde Suculento S.A.S.'),
      bank: str('BREB_BANK', 'Bancolombia'),
      /** Respaldo para quien aún no tiene Bre-B en su banco. */
      nequi: str('BREB_NEQUI_FALLBACK', ''),
      /** Mostrar el QR de cobro (data/breb-qr.ts) en vez de pedir que copien la llave. Con BREB_QR=false vuelve a la llave. */
      qr: bool('BREB_QR', true),
    },

    wompi: {
      publicKey: str('NEXT_PUBLIC_WOMPI_PUBLIC_KEY'),
      privateKey: str('WOMPI_PRIVATE_KEY'),
      integritySecret: str('WOMPI_INTEGRITY_SECRET'),
      eventsSecret: str('WOMPI_EVENTS_SECRET'),
      baseUrl: str('WOMPI_BASE_URL', 'https://sandbox.wompi.co/v1'),
    },
  },

  // ----------------------------------------------------------------- envíos
  shipping: {
    /** 'tarifa-propia' (activo hoy) | 'mipaquete' | 'envia'. */
    provider: str('SHIPPING_PROVIDER', 'tarifa-propia'),

    /**
     * Sin envío gratis por decisión del cliente (2026-11-13): se ignora SHIPPING_FREE_FROM a propósito, para que una
     * variable vieja en Railway no lo reactive. Para volver a ofrecerlo, cambiar esta línea.
     */
    freeShippingFrom: 0,

    /**
     * Bodega de despacho (origen de todas las guías): Calle 6 # 3c-08,
     * Soacha, Cundinamarca — confirmada por el negocio (misma dirección de
     * su página de Facebook), no un placeholder. DANE 25754000 verificado
     * contra /locate de Envia el 2026-09-13 (ver el mismo método en
     * docs/railway-deploy.md); el código no cambia porque sigue siendo
     * Soacha, solo cambió la dirección exacta.
     */
    origin: {
      departamento: str('SHIPPING_ORIGIN_DEPT', 'Cundinamarca'),
      ciudad: str('SHIPPING_ORIGIN_CITY', 'Soacha'),
      cityCode: str('SHIPPING_ORIGIN_CITY_CODE', '25754000'),
      /** El esquema lo exige, pero con el DANE presente Envia no lo usa. */
      postalCode: str('SHIPPING_ORIGIN_POSTAL_CODE', ''),
      // FIJOS desde la sede de Soacha (data/contacto.ts): es la misma dirección que se publica y la que viaja en la guía.
      // Es la dirección real (confirmada el 2-dic-2026): el pin de Google Maps no es preciso y no manda sobre este texto.
      direccion: SEDE_ENVIOS.direccion.split(',')[0].trim(),
      /** Barrio de la bodega (lo lee el mensajero de la recogida). */
      barrio: (SEDE_ENVIOS.direccion.split(',')[1] ?? '').trim(),
    },

    /** Contra entrega: se ofrece solo si el proveedor confirma cobertura. */
    codEnabled: bool('SHIPPING_COD_ENABLED', true),

    /**
     * Porcentaje del recaudo que se le suma al cliente por pagar contra entrega. 0 = lo asume el vivero (la
     * transportadora descuenta su comisión de lo que recauda). Confirmar la tarifa real con Interrapidísimo.
     */
    codFeePct: num('SHIPPING_COD_FEE_PCT', 0),

    /**
     * Cargo fijo por pagar contra entrega (COP), que se suma al ENVÍO del cliente (no es una línea aparte).
     * Cubre la comisión de recaudo de la transportadora (3,5 % a 5,2 %, con mínimos de $4.500-$4.760). 0 = lo asume el vivero.
     */
    codFeeFlat: num('SHIPPING_COD_FEE', 4500),
    /** Pedido mínimo y máximo (COP, total con envío) para ofrecer contra entrega. 0 en el máximo = sin tope. */
    codMinOrder: num('SHIPPING_COD_MIN', 50000),
    codMaxOrder: num('SHIPPING_COD_MAX', 800000),
    /**
     * false (recomendado): el pedido contra entrega NO genera la guía solo; queda en "pagados sin guía" hasta que alguien
     * lo confirme con el cliente por WhatsApp y pulse "Generar guía". true = la guía sale al crear el pedido.
     */
    codAutoGuide: bool('SHIPPING_COD_AUTO_GUIDE', false),

    /** Costo del domicilio de entrega el mismo día (Bogotá, Chía, Soacha). 0 = se confirma por WhatsApp. */
    sameDayFee: num('SHIPPING_SAME_DAY_FEE', 0),
    /** Hora límite (Bogotá, 0-23) para pedir entrega el mismo día. Pasada esa hora la opción no se ofrece. */
    sameDayCutoffHour: num('SHIPPING_SAME_DAY_CUTOFF_HOUR', 12),

    mipaquete: {
      apiKey: str('MIPAQUETE_API_KEY'),
      baseUrl: str('MIPAQUETE_BASE_URL', 'https://api-v2.dev.mipaquete.com'),
      webhookSecret: str('SHIPPING_WEBHOOK_SECRET'),
    },

    envia: {
      token: str('ENVIA_TOKEN'),
      baseUrl: str('ENVIA_BASE_URL', 'https://api-test.envia.com'),
      webhookSecret: str('SHIPPING_WEBHOOK_SECRET'),
      /** Transportadoras que se cotizan (códigos de Envía, separados por coma). Cada una que no cubra la ruta se ignora sin afectar al resto. */
      carriers: str('ENVIA_CARRIERS', 'tcc,interRapidisimo,serviEntrega,coordinadora'),
    },
  },

  // ------------------------------------------------------------------ admin
  /**
   * Token estático para llamar a las rutas de admin por script/curl (no para
   * el panel del navegador — eso usa el login de abajo). Sin él NI el login
   * configurado, las rutas de administración responden 503 en lugar de
   * quedar abiertas — un panel que marca pedidos como pagados no puede tener
   * autenticación opcional.
   */
  adminToken: str('ADMIN_API_TOKEN'),

  /**
   * SOLO DESARROLLO: abre el panel sin login (para revisar lo visual). Se ignora en producción.
   * Cuando exista el proveedor de identidad (IDP), esta variable desaparece.
   */
  adminOpen: bool('ADMIN_DEV_OPEN', false) && process.env.NODE_ENV !== 'production',

  /**
   * Login del panel /admin con Better Auth (lib/auth.ts): Google + enlace mágico al correo.
   * Solo entran los correos de ADMIN_EMAILS (separados por coma): es la lista blanca CERRADA; cualquier otro
   * correo, aunque tenga cuenta de Google, es rechazado. Quitar un correo de la lista cierra su acceso al instante.
   */
  adminEmails: (process.env.ADMIN_EMAILS ?? '')
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  /** Secreto de Better Auth (openssl rand -hex 32). Obligatorio en producción. */
  authSecret: str('BETTER_AUTH_SECRET'),
  googleClientId: str('GOOGLE_CLIENT_ID'),
  googleClientSecret: str('GOOGLE_CLIENT_SECRET'),
  /** Correo del enlace mágico, vía Resend (https://resend.com). `RESEND_FROM`: "Verde Suculento <acceso@tudominio.com>". */
  resendApiKey: str('RESEND_API_KEY'),
  resendFrom: str('RESEND_FROM'),

  /**
   * Meta (Facebook e Instagram). El píxel y el token salen de Administrador de eventos → el conjunto de datos.
   * Sin píxel o sin token, la compra no se envía a Meta (el píxel del navegador sigue su propio camino).
   */
  meta: {
    pixelId: str('NEXT_PUBLIC_META_PIXEL_ID'),
    /** Token de acceso de la API de conversiones: SECRETO, solo servidor. */
    token: str('META_CAPI_TOKEN'),
    apiVersion: str('META_API_VERSION', 'v27.0'),
    /** Solo para pruebas locales con un servidor falso. */
    graphBase: str('META_GRAPH_BASE', 'https://graph.facebook.com'),
    /** Solo para pruebas: los eventos aparecen en «Probar eventos». Quitar en producción. */
    testEventCode: str('META_TEST_EVENT_CODE'),
  },

  /**
   * Secreto que debe traer el header `Authorization: Bearer` de quien llame
   * a /api/admin/expirar por GET (el cron externo — ver docs/railway-deploy.md).
   * A diferencia de Vercel, Railway no inyecta esto solo: hay que generarlo
   * (`openssl rand -hex 32`), pegarlo como variable de entorno del servicio,
   * y configurar el mismo valor en quien sea que dispare la llamada
   * programada. Separado de `adminToken` porque uno lo escribe un humano en
   * el panel y el otro lo manda una máquina en automático.
   */
  cronSecret: str('CRON_SECRET'),

  /** Mercado Libre (API oficial, solo lectura de publicaciones) para sincronizar el catálogo. */
  mercadolibre: {
    appId: str('ML_APP_ID'),
    clientSecret: str('ML_CLIENT_SECRET'),
  },

  /** Ruta del archivo donde persisten los pedidos (ver lib/orders/store.ts). */
  ordersFile: str('ORDERS_FILE', '.data/orders.json'),

  /**
   * Redis propio (TCP) donde viven pedidos, catálogo, promociones, cuentas y
   * rate limiting. Autoalojado y sin límites (ver docs/redis-local.md).
   * Ej.: redis://127.0.0.1:6379 — en Railway, `${{Redis.REDIS_URL}}`.
   */
  redisUrl: str('REDIS_URL'),

  /**
   * ¿Corremos donde el disco local no se comparte entre rutas? En serverless
   * cada ruta es una función aparte, así que guardar pedidos en un archivo es
   * perderlos.
   *
   * Railway (y cualquier "servidor propio") NO entra aquí a propósito: es un
   * solo proceso de un solo contenedor, así que el archivo sí se comparte
   * entre rutas dentro de esa vida del contenedor. Pero el disco de Railway
   * no es persistente por defecto — un redeploy crea un contenedor nuevo con
   * disco vacío. Este flag no puede detectar eso (Railway no expone una
   * variable equivalente a VERCEL=1), así que en Railway la responsabilidad
   * de no perder pedidos es 100% operativa: o se configura Redis (REDIS_URL,
   * igual que en serverless) o se monta un Volume en el
   * directorio de `ORDERS_FILE`. Ver docs/railway-deploy.md.
   */
  serverless: Boolean(
    process.env.VERCEL ||
      process.env.NETLIFY ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.CF_PAGES
  ),
};

export type Env = typeof env;
