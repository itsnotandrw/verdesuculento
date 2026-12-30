/**
 * Id sintético de la opción "recoger en tienda". Compartido entre el
 * checkout (componente cliente) y el orquestador (servidor) — vive en su
 * propio archivo, sin importar `env` ni ningún adaptador, para que un
 * componente cliente lo pueda importar sin arrastrar código de servidor.
 */
export const RECOGER_TIENDA_QUOTE_ID = 'pickup:tienda:recoger';

/**
 * Dirección de recogida, para mostrarle al cliente en el checkout. Mismo
 * lugar que `SHIPPING_ORIGIN_*` en lib/env.ts (Calle 6 # 3c-08, Soacha,
 * Cundinamarca) — duplicado a mano porque el checkout es un componente
 * cliente y no puede leer variables de entorno de servidor. Si la bodega se
 * muda, actualizar los dos lugares.
 */
export const DIRECCION_RECOGIDA = {
  direccion: 'Calle 6 # 3c-08',
  ciudad: 'Soacha',
  departamento: 'Cundinamarca',
};

/** Transportadoras que se pueden elegir al registrar una guía hecha por fuera (código de Envía → nombre). */
export const TRANSPORTADORAS_GUIA: Record<string, string> = {
  coordinadora: 'Coordinadora',
  interRapidisimo: 'Inter Rapidísimo',
  serviEntrega: 'Servientrega',
  tcc: 'TCC',
};

/** Transportadoras que el vivero dejó de usar (código o nombre en minúsculas): no se cotizan ni se les compra guía. */
const RETIRADAS = ['coordinadora'];
export const esTransportadoraRetirada = (codigoONombre: string) => RETIRADAS.includes(codigoONombre.trim().toLowerCase());
