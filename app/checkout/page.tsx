'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { formatCOP } from '@/data/catalog';
import { DEPARTAMENTOS } from '@/lib/shipping/zonas';
import { ciudadesDe, OTRO_MUNICIPIO } from '@/lib/shipping/ciudades';
import { RECOGER_TIENDA_QUOTE_ID, DIRECCION_RECOGIDA } from '@/lib/shipping/constants';
import FotoCarrito from '@/components/FotoCarrito';
import PrecioPromo from '@/components/PrecioPromo';
import CuponBox from '@/components/CuponBox';
import RegalosSorpresa, { LineasRegalo } from '@/components/RegalosSorpresa';
import { LogoEnvio, LogoPago } from '@/components/LogosCheckout';
import { useCupon } from '@/hooks/useCupon';
import { tokenRecaptcha } from '@/lib/recaptcha-cliente';
import AvisoRecaptcha from '@/components/AvisoRecaptcha';
import BotonCatalogo from '@/components/BotonCatalogo';
import { anotarPedidoPorMedir, conversionAds } from '@/lib/google-ads';
import { leerAtribucion, metaIniciarPago } from '@/lib/meta-pixel';
import AvisoPedidoPendiente from '@/components/AvisoPedidoPendiente';
import ConfianzaCompra from '@/components/ConfianzaCompra';
import { CLAVE_ENLACE, VIGENCIA_ENLACE_MS } from '@/lib/enlace-compra';
import { guardarDestino, leerDestino } from '@/lib/destino';

const STEPS = ['Envío', 'Tus datos', 'Pago'];

interface Quote {
  id: string;
  carrier: string;
  /** Código de la transportadora (para el logo). */
  carrierCode?: string;
  service: string;
  cost: number;
  listCost: number;
  etaLabel: string;
  note?: string;
  /** Texto que reemplaza al valor cuando el costo aún no se conoce (entrega el mismo día). */
  costLabel?: string;
  /** Marca de la opción más barata / más rápida. */
  etiqueta?: string;
}

interface Metodo {
  id: string;
  label: string;
  description: string;
  instant: boolean;
}

interface FormData {
  /** Un solo campo en pantalla; al enviar se separa en nombre y apellido. */
  nombreCompleto: string;
  email: string;
  telefono: string;
  /**
   * Cédula o NIT del destinatario. TCC la exige para generar la guía —
   * probado contra su API real: sin esto, /ship/generate/ responde
   * "NIT/CC destino no puede ser vacío" y el pedido queda pagado sin poder
   * despachar. Las otras transportadoras no la piden, pero TCC compite en
   * varias rutas y a veces es la única opción, así que es obligatoria
   * siempre y no solo cuando el cliente elige TCC.
   */
  documento: string;
  /** Valor del desplegable: un municipio de la lista, o el centinela OTRO_MUNICIPIO. */
  ciudad: string;
  /** Solo se usa cuando `ciudad === OTRO_MUNICIPIO`: el nombre que el cliente escribe a mano. */
  ciudadOtra: string;
  departamento: string;
  direccion: string;
  barrio: string;
  /** Torre, apto, piso o punto de referencia. Va al campo de instrucciones de entrega, no al de barrio. */
  notas: string;
  codigoPostal: string;
}

const CLAVE_COMPRADOR = 'verde-comprador';
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const INITIAL_FORM: FormData = {
  nombreCompleto: '', email: '', telefono: '', documento: '',
  ciudad: '', ciudadOtra: '', departamento: '', direccion: '', barrio: '', notas: '', codigoPostal: '',
};

const CAMPOS_REQUERIDOS_DOMICILIO: Array<keyof FormData> = [
  'departamento', 'ciudad', 'nombreCompleto', 'telefono', 'documento', 'email', 'direccion',
];
// Recoger en tienda no necesita nada de dirección -- solo identificar a quién
// le entregamos.
const CAMPOS_REQUERIDOS_RECOGER: Array<keyof FormData> = [
  'nombreCompleto', 'telefono', 'documento', 'email',
];

/** «María José Pérez Gómez» → nombre «María José», apellido «Pérez Gómez». Con dos o tres palabras, la primera es el nombre. */
function partirNombre(completo: string) {
  const partes = completo.trim().split(/\s+/);
  const corte = partes.length >= 4 ? 2 : 1;
  return { nombre: partes.slice(0, corte).join(' ').slice(0, 60), apellido: partes.slice(corte).join(' ').slice(0, 60) };
}

/** ¿Se abrió hace poco un enlace de compra del vivero? */
function vinoPorEnlace() {
  try { return Date.now() - Number(localStorage.getItem(CLAVE_ENLACE) ?? 0) < VIGENCIA_ENLACE_MS; } catch { return false; }
}

/** La única opción de «Recoger en tienda»: no depende del destino ni de ninguna transportadora. */
const opcionRecoger = (): Quote => ({
  id: RECOGER_TIENDA_QUOTE_ID,
  carrier: 'Recoger en tienda',
  service: `${DIRECCION_RECOGIDA.direccion}, ${DIRECCION_RECOGIDA.ciudad}`,
  cost: 0,
  listCost: 0,
  etaLabel: 'Te avisamos por WhatsApp/correo cuando esté listo',
});

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotal, count, clear, couponCode, anotarPendiente } = useCart();

  const [step, setStep] = useState(0);
  const [atras, setAtras] = useState(false); // hacia dónde se desliza el paso que entra
  const [form, setForm] = useState<FormData>(INITIAL_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const [modoEntrega, setModoEntrega] = useState<'domicilio' | 'recoger'>('domicilio');

  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [cotizando, setCotizando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [codDisponible, setCodDisponible] = useState(false);
  // Opciones de envío que admiten contra entrega → cargo fijo que se suma a su envío. Llega de una segunda consulta.
  const [codOpciones, setCodOpciones] = useState<Record<string, number>>({});
  const cotizacionActual = useRef(0);

  const [metodos, setMetodos] = useState<Metodo[]>([]);
  const [metodo, setMetodo] = useState<string | null>(null);

  const [enviando, setEnviando] = useState(false);
  const [errorPedido, setErrorPedido] = useState<string | null>(null);
  const [autorizaDatos, setAutorizaDatos] = useState(false);
  const [faltaAutorizar, setFaltaAutorizar] = useState(false);
  const [verNotas, setVerNotas] = useState(false);
  // Destino: por defecto se BUSCA el municipio escribiendo («Med…»); las dos listas largas quedan como alternativa.
  const [listaDestino, setListaDestino] = useState(false);
  const [cambiandoDestino, setCambiandoDestino] = useState(false);
  const [consultaDestino, setConsultaDestino] = useState('');
  const [datosGuardados, setDatosGuardados] = useState(false);
  const indiceMunicipios = useMemo(
    () => DEPARTAMENTOS.flatMap((d) => ciudadesDe(d).filter((c) => c !== OTRO_MUNICIPIO).map((c) => ({ ciudad: c, departamento: d, c: plano(c), t: plano(`${c} ${d}`) }))),
    []
  );
  const resultadosDestino = useMemo(() => {
    const q = plano(consultaDestino);
    if (q.length < 2) return [];
    const empieza: typeof indiceMunicipios = [];
    const contiene: typeof indiceMunicipios = [];
    for (const m of indiceMunicipios) {
      if (m.c.startsWith(q)) empieza.push(m);
      else if (m.t.includes(q)) contiene.push(m);
    }
    return [...empieza, ...contiene].slice(0, 8);
  }, [consultaDestino, indiceMunicipios]);

  const quote = quotes.find((q) => q.id === quoteId) ?? null;
  const cupon = useCupon();
  const descuentoCupon = cupon.valido ? cupon.descuento : 0;
  // Contra entrega: lo recauda la transportadora, así que no aplica a recoger en tienda ni a entrega el mismo día.
  const contraEntregaPosible =
    codDisponible && !!quote && quote.id !== RECOGER_TIENDA_QUOTE_ID && !quote.id.startsWith('local:') && quote.id in codOpciones;
  // Con contra entrega el recaudo va DENTRO del envío (no es una línea aparte): el cliente ve un solo valor de envío.
  const recargoCod = metodo === 'COD' && quote && quote.id in codOpciones ? codOpciones[quote.id] : 0;
  const envio = (quote?.cost ?? 0) + recargoCod;
  const total = subtotal - descuentoCupon + envio;

  // Quien se devuelve desde la pasarela encuentra la página como la dejó: se reactiva el botón.
  useEffect(() => {
    const volvio = (e: PageTransitionEvent) => { if (e.persisted) setEnviando(false); };
    window.addEventListener('pageshow', volvio);
    return () => window.removeEventListener('pageshow', volvio);
  }, []);

  const irAlPaso = useRef<(n: number) => void>(() => undefined);
  useEffect(() => {
    const alVolver = (e: PopStateEvent) => irAlPaso.current(Number((e.state as { paso?: number } | null)?.paso ?? 0));
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  // El municipio que ya eligió (en un producto o en su zona de cultivo) llega puesto, y el que elija aquí se recuerda.
  useEffect(() => {
    leerDestino().then((d) => { if (d) setForm((prev) => (prev.departamento ? prev : { ...prev, ...d })); }).catch(() => undefined);
  }, []);
  useEffect(() => { if (form.ciudad === OTRO_MUNICIPIO) setListaDestino(true); }, [form.ciudad]);
  // Quien ya compró aquí encuentra sus datos puestos (solo en este navegador): se puede borrar cuando quiera.
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE_COMPRADOR) ?? 'null') as Record<string, unknown> | null;
      if (!g || typeof g !== 'object') return;
      const t = (k: string) => (typeof g[k] === 'string' ? (g[k] as string).slice(0, 160) : '');
      setForm((prev) => ({ ...prev, nombreCompleto: prev.nombreCompleto || t('nombreCompleto'), telefono: prev.telefono || t('telefono'), documento: prev.documento || t('documento'), email: prev.email || t('email'), direccion: prev.direccion || t('direccion') }));
      if (t('nombreCompleto') || t('email')) setDatosGuardados(true);
    } catch { /* sin almacenamiento o dato dañado */ }
  }, []);
  useEffect(() => {
    if (form.departamento && form.ciudad && form.ciudad !== OTRO_MUNICIPIO) guardarDestino({ departamento: form.departamento, ciudad: form.ciudad });
  }, [form.departamento, form.ciudad]);

  // Google Ads: «inició el pago», una vez por visita y solo con productos en el carrito.
  useEffect(() => {
    if (subtotal <= 0) return;
    try {
      if (sessionStorage.getItem('verde-pago-medido')) return;
      sessionStorage.setItem('verde-pago-medido', '1');
    } catch { /* sin almacenamiento: se mide igual */ }
    conversionAds('pago', subtotal);
    void metaIniciarPago(items.map((i) => ({ id: i.product.id, qty: i.qty, price: i.product.price })));
  }, [subtotal]); // eslint-disable-line react-hooks/exhaustive-deps

  // El desplegable guarda el municipio elegido, o el centinela "Otro
  // municipio…" si el cliente no lo encontró en la lista. La ciudad real a
  // cotizar/enviar sale de aquí, nunca del valor crudo del select.
  const eligiendoOtro = form.ciudad === OTRO_MUNICIPIO;
  const ciudadEfectiva = eligiendoOtro ? form.ciudadOtra.trim() : form.ciudad;

  // --- cotización: se dispara cuando ya hay destino y algo en el carrito
  const cotizar = useCallback(async () => {
    const idCotizacion = ++cotizacionActual.current;
    // Recoger en tienda no depende del destino ni de ninguna transportadora:
    // es una sola opción fija, gratis, siempre disponible.
    if (modoEntrega === 'recoger') {
      setQuotes([opcionRecoger()]);
      setQuoteId(RECOGER_TIENDA_QUOTE_ID);
      setCodDisponible(false);
      setCodOpciones({});
      setErrorEnvio(null);
      return;
    }

    if (!form.departamento.trim() || !ciudadEfectiva.trim() || items.length === 0) {
      setQuotes([]);
      setCodOpciones({});
      return;
    }

    setCotizando(true);
    setErrorEnvio(null);

    const lineasCotizacion = items.map((i) => ({
      productId: i.product.id,
      color: i.color.name,
      size: i.size,
      qty: i.qty,
    }));

    const consultarContraEntrega = async (id: number) => {
      try {
        const r = await fetch('/api/shipping/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ departamento: form.departamento, ciudad: ciudadEfectiva, codigoPostal: form.codigoPostal, lines: lineasCotizacion, cashOnDelivery: true }),
        });
        const d = await r.json();
        if (id !== cotizacionActual.current) return;
        const mapa: Record<string, number> = {};
        if (r.ok) for (const q of d.quotes ?? []) if (q.cashOnDeliveryAvailable) mapa[q.id] = q.cashOnDeliveryFee ?? 0;
        setCodOpciones(mapa);
      } catch {
        if (id === cotizacionActual.current) setCodOpciones({});
      }
    };

    try {
      const respuesta = await fetch('/api/shipping/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departamento: form.departamento,
          ciudad: ciudadEfectiva,
          codigoPostal: form.codigoPostal,
          lines: items.map((i) => ({
            productId: i.product.id,
            color: i.color.name,
            size: i.size,
            qty: i.qty,
          })),
        }),
      });

      const datos = await respuesta.json();
      if (idCotizacion !== cotizacionActual.current) return; // llegó tarde: el cliente ya cambió de opción
      if (!respuesta.ok) throw new Error(datos.error ?? 'No pudimos cotizar el envío.');

      setQuotes(datos.quotes ?? []);
      setCodDisponible(Boolean(datos.cod?.available));
      setCodOpciones({});
      // Segunda consulta, sin bloquear la primera: qué transportadoras recaudan en este destino y a qué costo.
      if (datos.cod?.available) void consultarContraEntrega(idCotizacion);
      // Se preselecciona la primera opción con costo conocido; la entrega el mismo día se elige a mano.
      setQuoteId((actual) =>
        datos.quotes?.some((q: Quote) => q.id === actual)
          ? actual
          : ((datos.quotes?.find((q: Quote) => !q.costLabel) ?? datos.quotes?.[0])?.id ?? null)
      );
    } catch (error) {
      if (idCotizacion !== cotizacionActual.current) return;
      setQuotes([]);
      setQuoteId(null);
      setErrorEnvio(error instanceof Error ? error.message : 'No pudimos cotizar el envío.');
    } finally {
      if (idCotizacion === cotizacionActual.current) setCotizando(false);
    }
  }, [modoEntrega, form.departamento, ciudadEfectiva, form.codigoPostal, items]);

  // Cambiar entre domicilio y recoger en tienda se refleja AL INSTANTE: sin esto, durante la espera de la cotización
  // (y mientras llega) seguían a la vista las opciones del modo anterior, y parecía que las transportadoras salían en «recoger».
  const elegirModo = (modo: 'domicilio' | 'recoger') => {
    if (modo === modoEntrega) return;
    cotizacionActual.current++; // cualquier cotización en camino deja de valer
    setModoEntrega(modo);
    setCodOpciones({});
    setCodDisponible(false);
    setErrorEnvio(null);
    if (modo === 'recoger') {
      setQuotes([opcionRecoger()]);
      setQuoteId(RECOGER_TIENDA_QUOTE_ID);
      setCotizando(false);
    } else {
      setQuotes([]);
      setQuoteId(null);
      // Con destino ya elegido se muestra «Cotizando…» desde el primer instante, en vez de una lista vacía o la de recoger.
      setCotizando(Boolean(form.departamento.trim() && ciudadEfectiva.trim() && items.length > 0));
    }
  };

  // Se espera a que el cliente termine de escribir "Otro municipio" antes de
  // cotizar; elegir de la lista ya no necesita esperar nada, pero el mismo
  // temporizador no hace daño en ese caso.
  const temporizador = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(cotizar, 450);
    return () => clearTimeout(temporizador.current);
  }, [cotizar]);

  // --- métodos de pago: los define el proveedor activo, no el checkout
  useEffect(() => {
    let vigente = true;
    fetch(`/api/payments/methods${contraEntregaPosible ? '?cod=1' : ''}`)
      .then((r) => r.json())
      .then((datos) => {
        if (!vigente) return;
        const lista: Metodo[] = datos.methods ?? [];
        setMetodos(lista);
        setMetodo((actual) => (lista.some((m) => m.id === actual) ? actual : (lista[0]?.id ?? null)));
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [contraEntregaPosible]);

  if (count === 0 && !enviando) {
    return (
      <div className="page-section" style={{ paddingTop: 160, textAlign: 'center' }}>
        <div className="container" style={{ maxWidth: 560 }}><AvisoPedidoPendiente /></div>
        <h1 className="display" style={{ fontSize: 'clamp(44px, 9vw, 72px)', marginBottom: 20 }}>Carrito vacío.</h1>
        <BotonCatalogo className="btn btn-primary">Ver catálogo →</BotonCatalogo>
      </div>
    );
  }

  const updateField = (field: keyof FormData, value: string) => {
    setForm((prev) => {
      // Cambiar de departamento invalida la ciudad elegida: la lista de
      // municipios depende del departamento, y un municipio de Antioquia
      // seleccionado antes de cambiar a Cundinamarca ya no tiene sentido.
      if (field === 'departamento' && value !== prev.departamento) {
        return { ...prev, departamento: value, ciudad: '', ciudadOtra: '' };
      }
      return { ...prev, [field]: value };
    });
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const elegirMunicipio = (m: { ciudad: string; departamento: string }) => {
    setForm((prev) => ({ ...prev, departamento: m.departamento, ciudad: m.ciudad, ciudadOtra: '' }));
    setErrors((prev) => ({ ...prev, departamento: undefined, ciudad: undefined }));
    setConsultaDestino('');
    setCambiandoDestino(false);
  };

  const olvidarDatos = () => {
    try { localStorage.removeItem(CLAVE_COMPRADOR); } catch { /* sin almacenamiento */ }
    setForm((prev) => ({ ...prev, nombreCompleto: '', telefono: '', documento: '', email: '', direccion: '' }));
    setDatosGuardados(false);
  };

  /** Qué le falta a un campo, o null si está bien. Sirve para el chulo verde y para no dejar pasar datos malos. */
  const problema = (campo: keyof FormData): string | null => {
    const v = form[campo].trim();
    if (!v) return 'Requerido';
    if (campo === 'nombreCompleto' && v.split(/\s+/).length < 2) return 'Escribe nombre y apellido';
    if (campo === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Email inválido';
    if (campo === 'telefono' && v.replace(/\D/g, '').length < 7) return 'Teléfono inválido';
    return null;
  };
  const camposDelPaso = (n: number): Array<keyof FormData> => {
    if (n === 0) return modoEntrega === 'recoger' ? [] : ['departamento', 'ciudad', ...(eligiendoOtro ? (['ciudadOtra'] as const) : [])];
    if (n === 1) return modoEntrega === 'recoger' ? CAMPOS_REQUERIDOS_RECOGER : CAMPOS_REQUERIDOS_DOMICILIO.filter((c) => c !== 'departamento' && c !== 'ciudad');
    return [];
  };
  const pasoListo = (n: number) => camposDelPaso(n).every((c) => !problema(c)) && (n !== 0 || (!!quoteId && !cotizando)) && (n !== 2 || (!!metodo && autorizaDatos));

  const llevarAlQueFalta = () => setTimeout(() => {
    // El primero que falta Y se ve: con el buscador de municipio, las listas de departamento y ciudad quedan ocultas.
    const falta = Array.from(document.querySelectorAll<HTMLElement>('.checkout-input[aria-invalid="true"]')).find((e) => e.offsetParent !== null);
    falta?.focus({ preventScroll: true });
    falta?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 50);

  const mostrarPaso = (n: number) => {
    setAtras(n < step);
    setStep(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // El botón «atrás» del celular vuelve al paso anterior en vez de sacar al cliente del checkout.
  irAlPaso.current = (n) => { if (n !== step && (n < step || Array.from({ length: n }, (_, i) => i).every(pasoListo))) mostrarPaso(n); };
  const volver = (n = step - 1) => window.history.go(n - step);

  const continuar = () => {
    const nuevos: Partial<Record<keyof FormData, string>> = {};
    for (const c of camposDelPaso(step)) { const p = problema(c); if (p) nuevos[c] = p; }
    setErrors(nuevos);
    if (Object.keys(nuevos).length > 0) { llevarAlQueFalta(); return; }
    if (step === 0) {
      if (cotizando) return;
      if (!quoteId) {
        if (quotes.length > 0) setErrorEnvio('Elige una opción de envío para continuar.');
        document.querySelector('.opciones-envio')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
    if (step === 2) { void confirmarPedido(); return; }
    (document.activeElement as HTMLElement | null)?.blur?.(); // cierra el teclado
    window.history.pushState({ paso: step + 1 }, '');
    mostrarPaso(step + 1);
  };

  /** «Siguiente» del teclado: pasa al campo que sigue y, en el último, al paso que sigue. */
  const alEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const todos = Array.from(document.querySelectorAll<HTMLInputElement>('.checkout-fields-grid input.checkout-input')).filter((i) => i.offsetParent !== null);
    const sigue = todos[todos.indexOf(e.currentTarget) + 1];
    if (sigue) sigue.focus(); else continuar();
  };

  const confirmarPedido = async () => {
    if (!metodo) return;
    if (!quoteId) { setErrorPedido('El envío cambió. Vuelve al paso «Envío» y elige una opción.'); return; }
    if (!autorizaDatos) {
      setFaltaAutorizar(true);
      document.getElementById('checkout-autoriza')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setEnviando(true);
    setErrorPedido(null);

    try {
      // `ciudadOtra` es un campo solo de este formulario, para el caso "Otro
      // municipio…"; la API espera `ciudad` con el nombre real ya resuelto.
      const { ciudadOtra: _ciudadOtra, nombreCompleto, ...datosEnvio } = form;

      // Recoger en tienda: se manda la dirección de la propia tienda en vez
      // de los campos de dirección (vacíos, ni se mostraron) -- así el
      // pedido queda con un destino real y legible en el panel admin, en
      // vez de campos en blanco.
      const direccionFinal =
        modoEntrega === 'recoger'
          ? { departamento: DIRECCION_RECOGIDA.departamento, ciudad: DIRECCION_RECOGIDA.ciudad, direccion: DIRECCION_RECOGIDA.direccion, barrio: '', codigoPostal: '' }
          : { ciudad: ciudadEfectiva };

      const recaptchaToken = await tokenRecaptcha('checkout');
      const respuesta = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recaptchaToken,
          autorizaDatos: true,
          porEnlace: vinoPorEnlace(),
          // Identificadores de Meta para contar la compra en la API de conversiones; null si rechazó las cookies.
          atribucion: leerAtribucion(),
          ...datosEnvio,
          ...partirNombre(nombreCompleto),
          ...direccionFinal,
          method: metodo,
          quoteId,
          couponCode: cupon.valido ? couponCode : undefined,
          lines: items.map((i) => ({
            productId: i.product.id,
            color: i.color.name,
            size: i.size,
            qty: i.qty,
          })),
        }),
      });

      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error ?? 'No pudimos crear el pedido.');

      // El carrito solo se vacía si el pedido ya quedó confirmado (contra entrega). Si falta pagar, se conserva y
      // se anota el pedido: quien se devuelve sin pagar lo retoma, y se descuenta cuando el pago se aprueba.
      anotarPedidoPorMedir(datos.order.reference);
      // Para la próxima compra en este celular (solo en el navegador; el cliente ya autorizó el uso de sus datos).
      try { localStorage.setItem(CLAVE_COMPRADOR, JSON.stringify({ nombreCompleto: form.nombreCompleto, telefono: form.telefono, documento: form.documento, email: form.email, direccion: modoEntrega === 'domicilio' ? form.direccion : '' })); } catch { /* sin almacenamiento */ }
      try { localStorage.removeItem(CLAVE_ENLACE); } catch { /* sin almacenamiento */ }
      if (datos.order.paymentStatus === 'approved') {
        clear();
      } else {
        anotarPendiente({
          ref: datos.order.reference,
          pagoRef: datos.order.paymentReference,
          metodo,
          total: datos.order.total,
          lineas: items.map((i) => ({ k: i.variantKey, q: i.qty })),
          t: Date.now(),
        });
      }
      // Wompi: se manda al cliente a la página segura de pago; el pedido ya existe y esperará el aviso de Wompi.
      const instrucciones = datos.intent?.instructions as { kind?: string; url?: string } | undefined;
      if (instrucciones?.kind === 'redirect' && instrucciones.url) {
        window.location.href = instrucciones.url;
        return;
      }
      // Carga completa a propósito: la etiqueta de anuncios no debe seguir activa en la página del pedido.
      window.location.assign(`/pedido/${datos.order.reference}`);
    } catch (error) {
      setErrorPedido(error instanceof Error ? error.message : 'No pudimos crear el pedido.');
      setEnviando(false);
    }
  };

  // Función (no componente) para que escribir no haga perder el foco.
  const campo = (field: keyof FormData) => {
    const f = CAMPOS.find((c) => c.field === field)!;
    return (
      <div key={f.field} style={{ gridColumn: f.full ? '1 / -1' : undefined, minWidth: 0 }}>
        <label htmlFor={`checkout-${f.field}`} className="checkout-label">
          {f.label}{' '}
          {errors[f.field] && (
            <span style={{ color: '#ef4444', textTransform: 'none', letterSpacing: 0 }}>({errors[f.field]})</span>
          )}
          {f.field !== 'notas' && !problema(f.field) && <Chulo className="campo-listo" />}
        </label>

        {f.field === 'departamento' ? (
          <select
            id="checkout-departamento"
            className="checkout-input"
            value={form.departamento}
            onChange={(e) => updateField('departamento', e.target.value)}
            aria-invalid={!!errors.departamento}
            style={{ borderColor: errors.departamento ? '#ef4444' : undefined }}
          >
            <option value="">Selecciona…</option>
            {DEPARTAMENTOS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        ) : f.field === 'ciudad' ? (
          // Desplegable, no texto libre: así nadie llega a "Bogota"
          // sin tilde o "Medellin" mal escrito y se topa con un
          // rechazo de cotización que no entiende. Depende del
          // departamento — sin uno elegido, solo hay un aviso.
          <select
            id="checkout-ciudad"
            className="checkout-input"
            value={form.ciudad}
            onChange={(e) => updateField('ciudad', e.target.value)}
            disabled={!form.departamento}
            aria-invalid={!!errors.ciudad}
            style={{ borderColor: errors.ciudad ? '#ef4444' : undefined }}
          >
            <option value="">
              {form.departamento ? 'Selecciona…' : '—'}
            </option>
            {form.departamento &&
              ciudadesDe(form.departamento).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
          </select>
        ) : (
          <input
            id={`checkout-${f.field}`}
            type={f.type}
            inputMode={f.inputMode}
            autoComplete={f.autoComplete}
            placeholder={f.placeholder}
            value={form[f.field]}
            onChange={(e) => updateField(f.field, e.target.value)}
            onKeyDown={alEnter}
            enterKeyHint="next"
            aria-invalid={!!errors[f.field]}
            className="checkout-input"
            style={{ borderColor: errors[f.field] ? '#ef4444' : undefined }}
          />
        )}
      </div>
    );
  };

  // Un solo botón, que dice qué sigue. Con el paso completo se enciende (color de compra y brillo).
  const buscandoEnvio = step === 0 && cotizando;
  const botonContinuar = (
    <button type="button" className={`btn btn-seguir ${pasoListo(step) ? 'btn-comprar-ya' : 'btn-primary'}`} onClick={continuar} disabled={enviando || buscandoEnvio || (step === 2 && !metodo)}>
      {enviando ? <><span className="spinner-sm" /> Creando pedido…</>
        : buscandoEnvio ? <><span className="spinner-sm" /> Cotizando…</>
        : step === 0 && camposDelPaso(0).some((c) => problema(c)) ? 'Elegir municipio'
        : <>{['Continuar', 'Ir a pagar', 'Confirmar pedido'][step]} <span className="btn-arrow">→</span></>}
    </button>
  );

  return (
    <div className="page-section pag-checkout" style={{ paddingTop: 120 }}>
      <div className="container" style={{ maxWidth: 960 }}>
        {!enviando && <AvisoPedidoPendiente />}
        <ol className="pasos" aria-label="Pasos de la compra">
          {STEPS.map((s, i) => (
            <li key={s} className={i < step ? 'hecho' : i === step ? 'actual' : ''} aria-current={i === step ? 'step' : undefined}>
              <button type="button" disabled={i >= step || enviando} onClick={() => volver(i)} aria-label={i < step ? `Volver a ${s}` : s}>
                <span className="paso-bola">{i < step ? <Chulo /> : i + 1}</span>
                <span className="paso-nombre">{s}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="checkout-layout">
        <div key={step} className={`paso-panel${atras ? ' atras' : ''}`}>
        {step === 0 && (
            <>
              <h2 className="display checkout-title">{modoEntrega === 'domicilio' ? '¿A dónde enviamos?' : 'Recoge en el vivero'}</h2>

              {/* --- domicilio vs. recoger en tienda --- */}
              <div className="modo-entrega" style={{ display: 'flex', gap: 10, marginBottom: 28 }}>
                <button
                  type="button"
                  className={`chip ${modoEntrega === 'domicilio' ? 'active' : ''}`}
                  onClick={() => elegirModo('domicilio')}
                >
                  Envío a domicilio
                </button>
                <button
                  type="button"
                  className={`chip ${modoEntrega === 'recoger' ? 'active' : ''}`}
                  onClick={() => elegirModo('recoger')}
                >
                  Recoger gratis
                </button>
              </div>

              {modoEntrega === 'recoger' && (
                <p className="checkout-hint" style={{ marginBottom: 28 }}>
                  Recoges en {DIRECCION_RECOGIDA.direccion}, {DIRECCION_RECOGIDA.ciudad},{' '}
                  {DIRECCION_RECOGIDA.departamento}. Te avisamos por correo o WhatsApp cuando esté listo.
                </p>
              )}

              {modoEntrega === 'domicilio' && (
                <>
                  {!listaDestino && (
                    <div className="destino-buscador" style={{ marginBottom: 18 }}>
                      {form.departamento && form.ciudad && form.ciudad !== OTRO_MUNICIPIO && !cambiandoDestino ? (
                        <div className="destino-elegido" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-elev)' }}>
                          <span style={{ fontWeight: 500 }}>📍 {form.ciudad}, {form.departamento}</span>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCambiandoDestino(true)}>Cambiar</button>
                        </div>
                      ) : (
                        <>
                          <label htmlFor="checkout-buscar-municipio" className="checkout-label">
                            Escribe tu municipio{' '}
                            {(errors.departamento || errors.ciudad) && <span style={{ color: '#ef4444', textTransform: 'none', letterSpacing: 0 }}>(Elige tu municipio)</span>}
                          </label>
                          <input
                            id="checkout-buscar-municipio"
                            type="text"
                            role="combobox"
                            aria-expanded={resultadosDestino.length > 0}
                            aria-controls="checkout-municipios"
                            autoComplete="off"
                            autoCapitalize="words"
                            enterKeyHint="search"
                            placeholder="Ej: Medellín, Bogotá, Cali…"
                            value={consultaDestino}
                            onChange={(e) => setConsultaDestino(e.target.value)}
                            aria-invalid={!!(errors.departamento || errors.ciudad)}
                            className="checkout-input"
                            style={{ borderColor: errors.departamento || errors.ciudad ? '#ef4444' : undefined }}
                          />
                          {resultadosDestino.length > 0 && (
                            <ul id="checkout-municipios" role="listbox" style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', background: 'var(--bg-elev)' }}>
                              {resultadosDestino.map((m) => (
                                <li key={`${m.departamento}-${m.ciudad}`} role="option" aria-selected={false}>
                                  <button type="button" onClick={() => elegirMunicipio(m)} style={{ width: '100%', textAlign: 'left', padding: '13px 16px', background: 'none', border: 0, borderBottom: '1px solid var(--border)', fontSize: 15, cursor: 'pointer', color: 'var(--fg)' }}>
                                    <b>{m.ciudad}</b> <span style={{ color: 'var(--fg-dim)' }}>· {m.departamento}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                          {consultaDestino.trim().length >= 2 && resultadosDestino.length === 0 && (
                            <p className="checkout-hint" style={{ marginTop: 8 }}>No encontramos ese municipio. Revisa cómo se escribe o elígelo de la lista.</p>
                          )}
                        </>
                      )}
                      <button type="button" onClick={() => setListaDestino(true)} style={{ background: 'none', border: 0, padding: '8px 0 0', color: 'var(--fg-dim)', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>Prefiero elegirlo de la lista</button>
                    </div>
                  )}
                  {listaDestino && (
                    <button type="button" onClick={() => { setListaDestino(false); setCambiandoDestino(false); }} style={{ background: 'none', border: 0, padding: '0 0 10px', color: 'var(--fg-dim)', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>Mejor lo busco escribiendo</button>
                  )}
                  <div className="checkout-fields-grid campos-destino" style={listaDestino ? undefined : { display: 'none' }}>
                    {campo('departamento')}
                    {campo('ciudad')}
                    {eligiendoOtro && (
                      <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                        <label htmlFor="checkout-ciudad-otra" className="checkout-label">
                          Nombre del municipio{' '}
                          {errors.ciudadOtra && (
                            <span style={{ color: '#ef4444', textTransform: 'none', letterSpacing: 0 }}>({errors.ciudadOtra})</span>
                          )}
                        </label>
                        <input
                          id="checkout-ciudad-otra"
                          type="text"
                          autoComplete="address-level2"
                          placeholder="Escribe el nombre de tu municipio"
                          value={form.ciudadOtra}
                          onChange={(e) => updateField('ciudadOtra', e.target.value)}
                          aria-invalid={!!errors.ciudadOtra}
                          className="checkout-input"
                          style={{ borderColor: errors.ciudadOtra ? '#ef4444' : undefined }}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* --- opciones de envío --- */}
              <div className="opciones-envio">
                <div className="eyebrow" style={{ marginBottom: 16 }}>Opciones de envío</div>
                <RegalosSorpresa compra={subtotal} ayuda={quote && !quote.costLabel ? quote.listCost - quote.cost : 0} />

                {modoEntrega === 'domicilio' && (!form.departamento || !ciudadEfectiva) ? (
                  <p className="checkout-hint">Elige tu municipio y aquí ves cuánto vale el envío.</p>
                ) : cotizando ? (
                  <p className="checkout-hint"><span className="spinner-sm" /> Cotizando con las transportadoras…</p>
                ) : errorEnvio ? (
                  <p className="checkout-hint" style={{ color: '#ef4444' }}>{errorEnvio}</p>
                ) : quotes.length === 0 ? (
                  <p className="checkout-hint">No hay cobertura para ese destino. Escríbenos y lo resolvemos.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {quotes.map((q) => (
                      <label key={q.id} className={`option-card ${quoteId === q.id ? 'active' : ''}${q.costLabel ? ' sin-precio' : ''}`}>
                        <input
                          type="radio"
                          name="envio"
                          value={q.id}
                          checked={quoteId === q.id}
                          onChange={() => setQuoteId(q.id)}
                          style={{ accentColor: 'var(--accent)', flexShrink: 0 }}
                        />
                        <LogoEnvio codigo={q.carrierCode} nombre={q.carrier} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span>{q.service} · {q.carrier}</span>
                            {q.etiqueta && <span className="badge-inline">{q.etiqueta}</span>}
                          </div>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--fg-dim)', marginTop: 3 }}>
                            {q.etaLabel}
                          </div>
                          {q.id in codOpciones && (
                            <span className="badge-inline" style={{ marginTop: 6, display: 'inline-block' }}>
                              Contra entrega disponible{codOpciones[q.id] > 0 ? ` · +${formatCOP(codOpciones[q.id])} en el envío` : ''}
                            </span>
                          )}
                          {q.note && (
                            <div style={{ fontSize: 12, color: 'var(--fg-dim)', marginTop: 6, lineHeight: 1.5 }}>{q.note}</div>
                          )}
                        </div>
                        <div className="mono opcion-costo" style={{ fontSize: 14, flexShrink: 0, textAlign: 'right' }}>
                          {q.costLabel ? (
                            <span style={{ color: 'var(--accent)', fontSize: 12 }}>{q.costLabel}</span>
                          ) : q.cost === 0 ? (
                            <span style={{ color: 'var(--accent)' }}>Gratis</span>
                          ) : (
                            formatCOP(q.cost)
                          )}
                          {!q.costLabel && q.cost < q.listCost && (
                            <div style={{ fontSize: 11, color: 'var(--fg-mute)', textDecoration: 'line-through' }}>
                              {formatCOP(q.listCost)}
                            </div>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

            </>
        )}

        {step === 1 && (
            <>
              <h2 className="display checkout-title">{modoEntrega === 'domicilio' ? '¿Quién lo recibe?' : '¿Quién lo recoge?'}</h2>
              {quote && (
                <button type="button" className="paso-resumen" onClick={() => volver(0)}>
                  <span><b>{modoEntrega === 'domicilio' ? `${ciudadEfectiva}, ${form.departamento}` : 'Recoger en tienda'}</b>{modoEntrega === 'domicilio' && <> · envío {quote.costLabel ? 'por confirmar' : quote.cost === 0 ? 'gratis' : formatCOP(quote.cost)}</>}</span>
                  <u>Cambiar</u>
                </button>
              )}
              {datosGuardados && (
                <p className="checkout-hint" style={{ margin: '-4px 0 14px' }}>
                  Puse tus datos de la última compra en este celular.{' '}
                  <button type="button" onClick={olvidarDatos} style={{ background: 'none', border: 0, padding: 0, color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer', fontSize: 'inherit' }}>No son mis datos, borrarlos</button>
                </p>
              )}
              <div className="checkout-fields-grid">
                {CAMPOS.filter((f) => !['departamento', 'ciudad', 'notas'].includes(f.field) && (modoEntrega === 'domicilio' || !f.soloDomicilio)).map((f) => campo(f.field))}
                {modoEntrega === 'domicilio' && (verNotas || form.notas
                  ? campo('notas')
                  : <button type="button" className="ver-notas" onClick={() => setVerNotas(true)}>+ Añadir apto, torre o punto de referencia</button>)}
              </div>

            </>
        )}

        {step === 2 && (
            <>
              <h2 className="display checkout-title">¿Cómo quieres pagar?</h2>

              <div style={{ display: 'grid', gap: 10 }}>
                {metodos.map((m) => (
                  <label key={m.id} className={`option-card ${metodo === m.id ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="pago"
                      value={m.id}
                      checked={metodo === m.id}
                      onChange={() => setMetodo(m.id)}
                      style={{ accentColor: 'var(--accent)', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {m.label}
                        {m.instant && <span className="badge-inline">Confirmación inmediata</span>}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--fg-dim)', marginTop: 4, lineHeight: 1.5 }}>
                        {m.description}
                        {m.id === 'COD' && quote && (codOpciones[quote.id] ?? 0) > 0 && ` El envío sube ${formatCOP(codOpciones[quote.id])} por el recaudo.`}
                      </div>
                    </div>
                    <LogoPago metodo={m.id} />
                  </label>
                ))}
              </div>

              <div className="checkout-note">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" style={{ color: 'var(--fg-dim)', flexShrink: 0 }} aria-hidden>
                  <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <p style={{ fontSize: 13, color: 'var(--fg-dim)', lineHeight: 1.55 }}>
                  No almacenamos datos de tarjetas ni claves bancarias. En el siguiente paso te damos los datos
                  exactos para pagar y la referencia de tu pedido.
                </p>
              </div>

              {errorPedido && (
                <p style={{ marginTop: 20, fontSize: 13, color: '#ef4444', lineHeight: 1.5 }}>{errorPedido}</p>
              )}

              <label id="checkout-autoriza" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 28, fontSize: 13, lineHeight: 1.55, color: 'var(--fg-dim)' }}>
                <input
                  type="checkbox"
                  checked={autorizaDatos}
                  onChange={(e) => { setAutorizaDatos(e.target.checked); setFaltaAutorizar(false); }}
                  aria-invalid={faltaAutorizar}
                  style={{ marginTop: 3, width: 17, height: 17, flexShrink: 0, accentColor: 'var(--accent)' }}
                />
                <span>
                  Autorizo el tratamiento de mis datos para procesar y entregar mi pedido, según la{' '}
                  <a href="/privacidad" target="_blank" rel="noopener" style={{ textDecoration: 'underline', color: 'var(--accent)' }}>política de tratamiento de datos</a>.
                </span>
              </label>
              {faltaAutorizar && <p role="alert" style={{ fontSize: 12.5, color: '#ef4444', marginTop: 8 }}>Marca la casilla para poder confirmar tu pedido.</p>}

              <AvisoRecaptcha />
            </>
        )}

          <div className="paso-botones">
            {step > 0 && <button type="button" className="btn btn-ghost" onClick={() => volver()} disabled={enviando}>← Volver</button>}
            <span className="solo-pc">{botonContinuar}</span>
          </div>
        </div>

        <OrderSummary items={items} subtotal={subtotal} envio={envio} total={total} quote={quote} descuentoCupon={descuentoCupon} cuponCode={cupon.code} recargoCod={recargoCod} />
        </div>

        <div className="barra-continuar solo-celular">
          <div>
            <span>{quote ? (quote.costLabel ? 'Total sin domicilio' : 'Total con envío') : 'Productos'}</span>
            <strong>{formatCOP(quote ? total : subtotal - descuentoCupon)}</strong>
          </div>
          {botonContinuar}
        </div>
      </div>
    </div>
  );
}

/** Chulo que se dibuja al aparecer. */
function Chulo({ className = '' }: { className?: string }) {
  return (
    <svg className={`chulo ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path pathLength={1} d="M5 13l4 4L19 7" />
    </svg>
  );
}

const CAMPOS: Array<{
  field: keyof FormData;
  label: string;
  type: string;
  placeholder: string;
  full?: boolean;
  inputMode?: 'text' | 'email' | 'tel' | 'numeric';
  autoComplete?: string;
  /** Recoger en tienda no necesita dirección: este campo no se muestra en ese modo. */
  soloDomicilio?: boolean;
}> = [
  { field: 'nombreCompleto', label: 'Nombre completo', type: 'text', placeholder: 'Nombre y apellido', full: true, autoComplete: 'name' },
  { field: 'telefono', label: 'Celular / WhatsApp', type: 'tel', placeholder: '300 000 0000', inputMode: 'tel', autoComplete: 'tel' },
  // Algunas transportadoras (TCC, confirmado) rechazan la guía sin esto.
  { field: 'documento', label: 'Cédula o NIT', type: 'text', placeholder: '1234567890', inputMode: 'numeric', autoComplete: 'off' },
  { field: 'email', label: 'Correo electrónico', type: 'email', placeholder: 'tu@email.com', full: true, inputMode: 'email', autoComplete: 'email' },
  { field: 'departamento', label: 'Departamento', type: 'text', placeholder: 'Cundinamarca', autoComplete: 'address-level1', soloDomicilio: true },
  { field: 'ciudad', label: 'Ciudad', type: 'text', placeholder: 'Bogotá', autoComplete: 'address-level2', soloDomicilio: true },
  { field: 'direccion', label: 'Dirección (con barrio)', type: 'text', placeholder: 'Calle 123 # 45-67, barrio El Poblado', full: true, autoComplete: 'street-address', soloDomicilio: true },
  // Torre/apto/piso van aparte de "barrio": la transportadora los lee de un
  // campo de instrucciones de entrega distinto, no del nombre del barrio.
  { field: 'notas', label: 'Apto, torre o punto de referencia (opcional)', type: 'text', placeholder: 'Apto 301, torre 2, edificio azul' },
];

function OrderSummary({
  items, subtotal, envio, total, quote, descuentoCupon, cuponCode, recargoCod = 0,
}: {
  items: ReturnType<typeof useCart>['items'];
  subtotal: number;
  envio: number;
  total: number;
  quote: Quote | null;
  descuentoCupon: number;
  cuponCode?: string;
  /** Parte del envío que corresponde al recaudo contra entrega. */
  recargoCod?: number;
}) {
  const { listSubtotal, linePrice } = useCart();
  return (
    <aside className="checkout-summary">
      <div className="eyebrow" style={{ marginBottom: 20 }}>Tu pedido</div>

      <div style={{ marginBottom: 20 }}>
        {items.map((item) => (
          <div key={item.variantKey} style={{ display: 'flex', gap: 12, marginBottom: 14, alignItems: 'center' }}>
            <div style={{ width: 48, height: 48, background: 'var(--bg-elev-2)', borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
              <FotoCarrito product={item.product} color={item.color.hex} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.product.name}</div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)' }}>×{item.qty}</div>
            </div>
            <div className="mono" style={{ fontSize: 13, flexShrink: 0 }}><PrecioPromo unit={linePrice(item).unit} list={linePrice(item).list} qty={item.qty} /></div>
          </div>
        ))}
        <LineasRegalo compra={subtotal} />
      </div>

      <CuponBox />

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8, fontSize: 14 }}>
          <span style={{ color: 'var(--fg-dim)' }}>Subtotal</span>
          <span className="mono">{formatCOP(listSubtotal)}</span>
        </div>
        {listSubtotal > subtotal && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8, fontSize: 14, color: 'var(--accent)' }}>
            <span>Promociones</span>
            <span className="mono">−{formatCOP(listSubtotal - subtotal)}</span>
          </div>
        )}
        {descuentoCupon > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8, fontSize: 14, color: 'var(--accent)' }}>
            <span>Cupón {cuponCode}</span>
            <span className="mono">−{formatCOP(descuentoCupon)}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16, fontSize: 14 }}>
          <span style={{ color: 'var(--fg-dim)', minWidth: 0 }}>
            Envío
            {quote && <span className="mono" style={{ display: 'block', fontSize: 11, color: 'var(--fg-mute)' }}>{quote.etaLabel}</span>}
            {quote && !quote.costLabel && quote.listCost > quote.cost && <span className="mono" style={{ display: 'block', fontSize: 11, color: 'var(--accent)' }}>Vale {formatCOP(quote.listCost)}: el vivero paga {formatCOP(quote.listCost - quote.cost)}</span>}
            {recargoCod > 0 && <span className="mono" style={{ display: 'block', fontSize: 11, color: 'var(--fg-mute)' }}>Incluye {formatCOP(recargoCod)} de recaudo contra entrega</span>}
          </span>
          <span className="mono" style={{ flexShrink: 0 }}>
            {quote ? (quote.costLabel ? <span style={{ color: 'var(--accent)', fontSize: 12 }}>{quote.costLabel}</span> : envio === 0 ? <span style={{ color: 'var(--accent)' }}>Gratis</span> : formatCOP(envio)) : '—'}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
          <span className="display" style={{ fontSize: 22 }}>Total</span>
          <span className="display" style={{ fontSize: 28 }}>{formatCOP(total)}</span>
        </div>
      </div>

      <ConfianzaCompra />
    </aside>
  );
}
