/**
 * GET /api/admin/meta — ¿Meta acepta el token guardado para enviar eventos a este píxel? (solo admin).
 *
 * Un token de la API de conversiones solo sirve para ENVIAR eventos: no puede leer datos del píxel (eso da «Missing
 * Permission» aunque el token esté bien). Por eso la revisión manda al endpoint de eventos una lista VACÍA: Meta primero
 * revisa el token y el permiso y después se queja de que no hay eventos. Así se distingue «token inválido o vencido» (190),
 * «sin permiso para este píxel» (200 o similar) y «aceptado» (queja por los datos vacíos), sin crear ningún evento.
 * Nunca devuelve el token.
 */

import { autorizarAdmin, fallo, ok } from '@/lib/api';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

interface ErrorMeta { message?: string; code?: number; error_subcode?: number; type?: string }

function interpretarRespuestaMeta(estado: number, cuerpo: { events_received?: number; error?: ErrorMeta }): { valido: boolean; mensaje: string } {
  if (estado < 400 && !cuerpo.error) return { valido: true, mensaje: 'Meta aceptó el token para este píxel.' };
  const e = cuerpo.error ?? {};
  const texto = (e.message ?? '').toLowerCase();
  if (e.code === 190 || e.type === 'OAuthException' && /access token|session|expired/.test(texto)) return { valido: false, mensaje: 'El token es inválido o venció. Genera uno nuevo en el Administrador de eventos y reemplázalo en Railway.' };
  if (e.code === 200 || e.code === 10 || /permission/.test(texto)) return { valido: false, mensaje: 'El token no tiene permiso sobre este píxel. Genéralo desde el conjunto de datos de ESTE píxel.' };
  if (e.code === 100 && /unsupported|does not exist|cannot be loaded|object with id/.test(texto)) return { valido: false, mensaje: 'Meta no encuentra ese píxel con este token. Revisa que el ID y el token sean del mismo conjunto de datos.' };
  // Con una lista vacía, quejarse de los datos significa que el token y el píxel ya pasaron la revisión.
  if (e.code === 100) return { valido: true, mensaje: 'Meta aceptó el token y el píxel (se quejó solo de que la lista de eventos iba vacía, a propósito).' };
  return { valido: false, mensaje: `Meta respondió: ${(e.message ?? 'error desconocido').slice(0, 200)}` };
}

export async function GET(request: Request) {
  const noAutorizado = await autorizarAdmin(request);
  if (noAutorizado) return noAutorizado;
  try {
    const { pixelId, token, apiVersion, graphBase, testEventCode } = env.meta;
    const salida: Record<string, unknown> = { pixelId: pixelId || null, tokenConfigurado: Boolean(token), modoPrueba: Boolean(testEventCode) };
    if (!pixelId || !token) {
      return ok({ ...salida, valido: false, mensaje: !pixelId ? 'Falta NEXT_PUBLIC_META_PIXEL_ID.' : 'Falta META_CAPI_TOKEN.' });
    }
    const respuesta = await fetch(`${graphBase}/${apiVersion}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [] }),
      cache: 'no-store',
    });
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { events_received?: number; error?: ErrorMeta };
    const veredicto = interpretarRespuestaMeta(respuesta.status, cuerpo);
    return ok({ ...salida, ...veredicto, estado: respuesta.status, codigoMeta: cuerpo.error?.code ?? null, mensajeDeMeta: cuerpo.error?.message?.slice(0, 200) ?? null });
  } catch (error) {
    return fallo(error, 'GET /api/admin/meta');
  }
}
