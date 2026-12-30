/**
 * Respuestas a las dudas más comunes: las usa el panel del botón de ayuda y las respuestas rápidas del admin.
 * Solo se afirma lo que la tienda ya publica. PENDIENTE de confirmar con el cliente: qué preguntan más, las
 * condiciones de la garantía (plazo, fotos, envío de la reposición) y si hay entrega los domingos y festivos.
 */

import { CONTACTO, MISMO_DIA_CORTE_TEXTO, MISMO_DIA_MUNICIPIOS, TIEMPO_ENTREGA } from '@/data/contacto';
import { REPUTACION } from '@/data/reputacion';
import { APOYO_ENVIO, ENVIO_GRATIS, REGALO } from '@/lib/beneficios';

export const PREGUNTAS_IDS = ['envio', 'pago', 'garantia', 'clima', 'confianza'] as const;
export type PreguntaId = (typeof PREGUNTAS_IDS)[number];

export const PREGUNTAS: Array<{ id: PreguntaId; pregunta: string; respuesta: string }> = [
  {
    id: 'envio',
    pregunta: '¿Cuánto vale el envío?',
    respuesta: `Depende de tu municipio: lo ves en cada producto y antes de pagar.${APOYO_ENVIO.activo ? ` En compras desde $${APOYO_ENVIO.desde.toLocaleString('es-CO')} pagamos la mitad del envío por transportadora, hasta $${APOYO_ENVIO.tope.toLocaleString('es-CO')}.` : ''}${ENVIO_GRATIS.activo ? ` Desde $${ENVIO_GRATIS.desde.toLocaleString('es-CO')} el envío es gratis con la transportadora más económica.` : ''}${REGALO.activo ? ` Desde $${REGALO.desde.toLocaleString('es-CO')} te regalamos ${REGALO.nombre.toLowerCase()}, hasta agotar existencias.` : ''} Llega en ${TIEMPO_ENTREGA}. En ${MISMO_DIA_MUNICIPIOS.join(', ')} hay entrega el mismo día si compras ${MISMO_DIA_CORTE_TEXTO} También puedes recoger gratis en Soacha.`,
  },
  {
    id: 'pago',
    pregunta: '¿Es seguro pagar aquí?',
    respuesta: 'Sí. Pagas en la página segura de Wompi (de Bancolombia) con tarjeta, PSE, Nequi o Bancolombia, o por transferencia Bre-B. La tienda no guarda los datos de tu tarjeta ni tus claves.',
  },
  {
    id: 'garantia',
    pregunta: '¿Y si la planta llega mal?',
    respuesta: 'Si tu planta no sobrevive al envío, la reponemos.',
  },
  {
    id: 'clima',
    pregunta: '¿Se da en mi clima?',
    respuesta: 'Cada producto indica su clima. Elige tu municipio con el botón de ubicación de arriba y te mostramos qué se da donde vives.',
  },
  {
    id: 'confianza',
    pregunta: '¿Quiénes son?',
    respuesta: `Un vivero de Soacha (${CONTACTO.sedes[0].direccion}). En Mercado Libre somos ${REPUTACION.medalla}, con ${REPUTACION.ventas.toLocaleString('es-CO')} ventas y ${REPUTACION.positivas}% de calificaciones positivas.`,
  },
];
