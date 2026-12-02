import type { Order, ShipmentStatus, TrackingEvent } from '@/lib/orders/types';

export interface ShippingAddress {
  departamento: string;
  ciudad: string;
  direccion?: string;
  barrio?: string;
  codigoPostal?: string;
  /**
   * Código DANE del municipio. Es la fuente #1 de errores al integrar
   * agregadores: cada uno tiene su propio catálogo de ciudades y no aceptan
   * texto libre. Se resuelve con `lib/shipping/ciudades.ts`.
   */
  cityCode?: string;
}

export interface ShippingParcel {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  declaredValue: number;
}

export interface QuoteRequest {
  destination: ShippingAddress;
  parcel: ShippingParcel;
  /** Subtotal de la mercancía: define si aplica el envío gratis. */
  merchandiseValue: number;
  /** Si el cliente quiere pagar al recibir, la tarifa cambia. */
  cashOnDelivery?: boolean;
}

export interface ShippingQuote {
  /**
   * Determinista: `proveedor:transportadora:servicio`. El checkout devuelve
   * este id al crear el pedido y el servidor **re-cotiza** para obtener el
   * precio; nunca confía en el monto que venga del navegador.
   */
  id: string;
  provider: string;
  carrier: string;
  carrierCode: string;
  service: string;
  serviceCode: string;
  cost: number;
  /** Costo antes del descuento por envío gratis, para poder mostrar el tachado. */
  listCost: number;
  currency: 'COP';
  etaMinDays: number;
  etaMaxDays: number;
  etaLabel: string;
  cashOnDeliveryAvailable: boolean;
  cashOnDeliveryFee: number;
  /** Aviso para el cliente (zona especial, ruta lenta, etc.). */
  note?: string;
  /** Si existe, se muestra en lugar del valor (p. ej. "Se confirma por WhatsApp" cuando el costo aún no se conoce). */
  costLabel?: string;
  /** Marca de la opción más barata / más rápida de todas las que se ofrecen. */
  etiqueta?: 'Más barata' | 'Más rápida';
}

export interface CodCoverage {
  available: boolean;
  /** Comisión del recaudo, en pesos, ya calculada sobre el total. */
  fee: number;
  /** Días hábiles que tarda el giro del dinero recaudado. */
  settlementDays: number;
  reason?: string;
}

export interface CreateShipmentInput {
  order: Order;
  quote: ShippingQuote;
  /** Monto a recaudar al entregar. Solo en contra entrega. */
  cashOnDelivery?: number;
}

export interface CreatedShipment {
  provider: string;
  carrier: string;
  service: string;
  trackingNumber: string;
  labelUrl?: string;
  /** Lo que se le cotizó al cliente — nunca cambia por lo que cobre la transportadora después. */
  cost: number;
  codAmount?: number;
  status: ShipmentStatus;
  externalId?: string;
  /**
   * Lo que la transportadora facturó de verdad al generar la guía, si el
   * proveedor lo informa (Envia lo trae en `/ship/generate/`). No hay
   * reserva de tarifa entre cotizar y generar —confirmado en su propia
   * documentación—, así que el precio pudo moverse en el tiempo que pasó
   * entre que el cliente vio el total y que se aprobó el pago. Sirve para
   * detectar esa diferencia, no para cobrarle otra cosa al cliente.
   */
  actualCost?: number;
  /** Saldo restante en la cuenta del proveedor tras esta guía, si lo informa. */
  providerBalance?: number;
}

export interface CancelShipmentInput {
  trackingNumber: string;
  /** Código de la transportadora en el proveedor (p. ej. 'tcc'). */
  carrierCode: string;
}

export interface CancelShipmentResult {
  /** Si el proveedor devolvió el valor de la guía al saldo. */
  balanceReturned?: boolean;
  message?: string;
}

export interface PickupInput {
  carrierCode: string;
  trackingNumbers: string[];
  /** AAAA-MM-DD */
  date: string;
  /** Horas (0-23) de la franja en la que el mensajero puede pasar. */
  timeFrom: number;
  timeTo: number;
  totalWeightKg: number;
  instructions?: string;
}

export interface PickupResult {
  pickupNumber: string;
  date: string;
  timeFrom: string;
  timeTo: string;
  /** Tarifa de la recogida, si el proveedor la informa. */
  fee?: number;
}

/** Situación de una guía en el proveedor ahora mismo. */
export interface EstadoGuia {
  /** Estado actual; sin definir si el proveedor responde algo que no sabemos interpretar (no se cambia nada). */
  estado?: ShipmentStatus;
  /** Cancelada en el proveedor. */
  anulada: boolean;
  eventos: TrackingEvent[];
}

export interface ShippingWebhookEvent {
  /** Id del evento en el proveedor: la clave de idempotencia. */
  eventId: string;
  trackingNumber: string;
  status: ShipmentStatus;
  description: string;
  occurredAt: string;
  location?: string;
}

export type { TrackingEvent, ShipmentStatus };

/** El proveedor existe pero le faltan credenciales. */
export class ShippingNotConfiguredError extends Error {
  constructor(proveedor: string, falta: string) {
    super(
      `El proveedor de envíos "${proveedor}" no está configurado: falta ${falta}. ` +
        `Revisa .env.local (ver .env.example).`
    );
    this.name = 'ShippingNotConfiguredError';
  }
}

/** La transportadora no permite anular la guía por API (hay que pedírselo a ella directamente). */
export class CancelNotSupportedError extends Error {
  constructor(transportadora: string) {
    super(
      `${transportadora} no permite anular la guía desde aquí. Escríbele directamente a la transportadora con el número de guía para cancelarla.`
    );
    this.name = 'CancelNotSupportedError';
  }
}

/** El destino no tiene cobertura de recaudo contra entrega. */
export class CodNotAvailableError extends Error {
  constructor(destino: string) {
    super(`No hay cobertura de contra entrega para ${destino}.`);
    this.name = 'CodNotAvailableError';
  }
}

/**
 * No se pudo identificar el municipio de destino.
 *
 * Es un error del cliente, no del sistema: escribió mal la ciudad o eligió un
 * departamento que no le corresponde. Tiene su propia clase para que el
 * checkout muestre "no encontramos ese municipio" en vez de "intenta de nuevo
 * en un momento", que lo dejaría reintentando lo mismo para siempre.
 */
export class DestinoNoResueltoError extends Error {
  constructor(ciudad: string, departamento: string) {
    super(
      `No encontramos el municipio "${ciudad}" en ${departamento}. ` +
        'Revisa que el nombre esté bien escrito y que corresponda al departamento.'
    );
    this.name = 'DestinoNoResueltoError';
  }
}

/**
 * Ninguna transportadora devolvió tarifa para esta ruta, ni siquiera tras
 * reintentar la ronda completa.
 *
 * A propósito NO dice "no hay cobertura para tu ciudad": verificado contra la
 * API real que rutas con cobertura confirmada (varias transportadoras
 * cotizando normalmente) pueden devolver vacío las cuatro a la vez en un mal
 * momento puntual — Coordinadora e Inter Rapidísimo son intermitentes bajo
 * carga (ver conReintento en envia.ts). Decirle al comprador "no cotizamos
 * aquí" cuando en realidad sí hay servicio lo espanta sin necesidad; el
 * mensaje invita a reintentar en vez de eso.
 */
export class SinTarifasError extends Error {
  constructor() {
    super(
      'No pudimos calcular el envío para esta dirección en este momento. ' +
        'Intenta de nuevo en unos segundos — es probable que sea un tropiezo pasajero ' +
        'de una transportadora, no falta de cobertura.'
    );
    this.name = 'SinTarifasError';
  }
}
