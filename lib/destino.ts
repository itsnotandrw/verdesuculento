/**
 * A dónde quiere el cliente que le llegue (departamento y municipio), recordado en su navegador para no preguntarlo
 * dos veces: lo usan la ficha del producto (costo del envío) y el formulario de compra. Sale de lo que eligió en
 * cualquiera de los dos o, si no, de su zona de cultivo.
 */

import { MUNICIPIOS, ZONA_KEY, cargarMunicipios, claveZona } from '@/data/zonas';

export const DESTINO_KEY = 'verde-destino';
export const EVENTO_DESTINO = 'verde-destino-cambio';

export interface Destino {
  departamento: string;
  ciudad: string;
}

/** Listas del desplegable (se descargan aparte: son 1.123 municipios). */
export async function cargarListas() {
  const [{ DEPARTAMENTOS }, { ciudadesDe, OTRO_MUNICIPIO }] = await Promise.all([import('@/lib/shipping/zonas'), import('@/lib/shipping/ciudades')]);
  return {
    departamentos: DEPARTAMENTOS,
    /** Solo municipios de la lista (sin «Otro municipio…»). */
    ciudades: (departamento: string) => ciudadesDe(departamento).filter((c) => c !== OTRO_MUNICIPIO),
  };
}

const plano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function guardarDestino(destino: Destino) {
  try { localStorage.setItem(DESTINO_KEY, JSON.stringify(destino)); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event(EVENTO_DESTINO));
}

export async function leerDestino(): Promise<Destino | null> {
  let guardado: string | null = null;
  let zona: string | null = null;
  try { guardado = localStorage.getItem(DESTINO_KEY); zona = localStorage.getItem(ZONA_KEY); } catch { return null; }
  if (!guardado && !zona) return null;
  const listas = await cargarListas();
  const valido = (d: Destino) => listas.departamentos.includes(d.departamento) && listas.ciudades(d.departamento).includes(d.ciudad);
  if (guardado) {
    try { const d = JSON.parse(guardado) as Destino; if (valido(d)) return { departamento: d.departamento, ciudad: d.ciudad }; } catch { /* dato dañado */ }
  }
  if (!zona) return null;
  const municipio = MUNICIPIOS.find((m) => claveZona(m) === zona) ?? (await cargarMunicipios()).find((m) => claveZona(m) === zona);
  if (!municipio) return null;
  // Bogotá es departamento aparte en el formulario de envío.
  const esBogota = plano(municipio.name).startsWith('bogota');
  const departamento = listas.departamentos.find((d) => (esBogota ? plano(d).startsWith('bogota') : plano(d) === plano(municipio.dept)));
  if (!departamento) return null;
  const ciudades = listas.ciudades(departamento);
  const ciudad = ciudades.find((c) => plano(c) === plano(municipio.name)) ?? (esBogota ? ciudades[0] : undefined);
  return ciudad ? { departamento, ciudad } : null;
}
