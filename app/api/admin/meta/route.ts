/**
 * GET /api/admin/meta — ¿Meta reconoce el píxel y el token guardados en el servidor? (solo admin).
 *
 * Hace una consulta de SOLO LECTURA a Meta con el token configurado (no crea ni envía ningún evento) y dice si el píxel
 * responde. Nunca devuelve el token: solo si existe, el ID del píxel y el mensaje de Meta si algo falla.
 */

import { autorizarAdmin, fallo, ok } from '@/lib/api';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const noAutorizado = await autorizarAdmin(request);
  if (noAutorizado) return noAutorizado;
  try {
    const { pixelId, token, apiVersion, graphBase, testEventCode } = env.meta;
    const salida: Record<string, unknown> = {
      pixelId: pixelId || null,
      tokenConfigurado: Boolean(token),
      modoPrueba: Boolean(testEventCode),
    };
    if (!pixelId || !token) {
      return ok({ ...salida, valido: false, mensaje: !pixelId ? 'Falta NEXT_PUBLIC_META_PIXEL_ID.' : 'Falta META_CAPI_TOKEN.' });
    }
    const respuesta = await fetch(`${graphBase}/${apiVersion}/${encodeURIComponent(pixelId)}?fields=id,name&access_token=${encodeURIComponent(token)}`, { cache: 'no-store' });
    const datos = (await respuesta.json().catch(() => ({}))) as { id?: string; name?: string; error?: { message?: string; code?: number } };
    if (!respuesta.ok || !datos.id) {
      return ok({ ...salida, valido: false, estado: respuesta.status, mensaje: datos.error?.message?.slice(0, 300) ?? 'Meta no reconoció el píxel con ese token.', codigoMeta: datos.error?.code ?? null });
    }
    return ok({ ...salida, valido: true, nombreDelPixel: datos.name ?? null, mensaje: 'Meta reconoce el píxel con el token guardado.' });
  } catch (error) {
    return fallo(error, 'GET /api/admin/meta');
  }
}
