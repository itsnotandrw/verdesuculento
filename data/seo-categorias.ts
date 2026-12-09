/**
 * Texto para buscadores de cada categoría del catálogo: título, descripción, encabezado principal, un texto de
 * introducción (visible, debajo de los productos) y preguntas frecuentes. Escrito en el idioma en que la gente busca
 * («plantas de arándano», «frutales exóticos», «granado»), no con el nombre interno de la categoría.
 */
export interface SeoCategoria {
  /** Título de la pestaña y de Google (sin la marca). */
  titulo: string;
  descripcion: string;
  /** Encabezado principal de la página (H1). */
  h1: string;
  intro: string[];
  preguntas: Array<{ pregunta: string; respuesta: string }>;
  /** Búsquedas que esta categoría atiende, para enlazar y para el texto. */
  noindex?: boolean;
}

const ENVIO = {
  pregunta: '¿Hacen envíos a toda Colombia?',
  respuesta: 'Sí. Enviamos a todo el país con transportadora, con número de guía para seguir tu pedido. Si la transportadora te llama, recibe las plantas el mismo día para que lleguen en su mejor estado.',
};

export const SEO_CATEGORIAS: Record<string, SeoCategoria> = {
  'frutales-exoticos': {
    titulo: 'Frutales Exóticos: Granado, Rambután, Mangostino y más',
    descripcion: 'Compra plantas de frutales exóticos en Colombia: granado, rambután, mangostino, jabuticaba, caimito, yaca y más. Envío a toda Colombia con garantía de plantas vivas.',
    h1: 'Frutales exóticos para clima cálido',
    intro: [
      'Los frutales exóticos son árboles de frutas poco comunes en la mesa colombiana, como el rambután, el mangostino, la jabuticaba, el caimito, la yaca, el macambo o la fruta milagrosa. La mayoría se da bien en clima cálido, y algunos, como el granado, también en clima templado. Aquí encuentras las plantas listas para sembrar, con su nombre común y científico para que sepas exactamente qué estás comprando.',
      'Cada ficha indica la altura sobre el nivel del mar donde se da la planta, la luz y el riego que necesita, el tiempo aproximado hasta la primera cosecha y el tamaño con el que la recibes. Si no sabes cuál elegir para tu finca o tu patio, escríbenos por WhatsApp y te orientamos según la altura de tu municipio.',
    ],
    preguntas: [
      { pregunta: '¿Qué frutales exóticos se pueden sembrar en clima cálido?', respuesta: 'Entre los que tenemos están el rambután, el mangostino, la jabuticaba, el caimito, la yaca, el macambo, el copoazú, el araza, la acerola y la fruta milagrosa. El granado también se adapta a climas cálidos y templados.' },
      { pregunta: '¿Cuánto tardan en dar fruto?', respuesta: 'Depende de la especie, de la planta que recibes y del manejo. En cada ficha aparece el tiempo aproximado de producción; algunas especies tardan pocos años y otras bastante más.' },
      { pregunta: '¿Se pueden sembrar en maceta?', respuesta: 'Varios se adaptan a macetas grandes mientras son jóvenes, pero para que den fruto con regularidad lo mejor es sembrarlos en el suelo, con buen drenaje y el espacio que cada árbol necesita.' },
      ENVIO,
    ],
  },
  'frutales-calido': {
    titulo: 'Plantas Frutales de Clima Cálido: Aguacate, Mango, Guayaba',
    descripcion: 'Compra árboles frutales para clima cálido en Colombia: aguacate, mango, guayaba, café, maracuyá, gulupa y más. Envío a toda Colombia con garantía de plantas vivas.',
    h1: 'Plantas frutales de clima cálido',
    intro: [
      'Los frutales de clima cálido son los árboles y plantas que producen mejor en tierras bajas y medias del trópico: aguacate, mango, guayaba, tamarindo, mamoncillo, pomarrosa, guanábana, café Castillo y maracuyá, entre otros. Son una buena opción para fincas, huertas familiares y patios con sol abundante.',
      'En cada ficha encuentras la altura sobre el nivel del mar recomendada, el riego, el tiempo hasta la primera cosecha y el tamaño de la planta al recibirla. Elige según la altura de tu municipio: una planta fuera de su rango de altura crece, pero produce poco.',
    ],
    preguntas: [
      { pregunta: '¿Qué árboles frutales se dan en clima cálido?', respuesta: 'Aguacate, mango, guayaba, tamarindo, mamoncillo, pomarrosa, guanábana, maracuyá y café Castillo, entre otros. Revisa en cada ficha la altura recomendada.' },
      { pregunta: '¿Cómo sé si una planta sirve para mi municipio?', respuesta: 'Mira la altura sobre el nivel del mar de tu municipio y compárala con el rango que indica la ficha. Si tienes dudas, escríbenos por WhatsApp.' },
      { pregunta: '¿Cuánto demora el primer fruto?', respuesta: 'Cada especie es distinta y depende del manejo. La ficha de cada producto trae el tiempo aproximado de producción.' },
      ENVIO,
    ],
  },
  'frutales-frio': {
    titulo: 'Árboles Frutales de Clima Frío: Manzano, Pera, Durazno',
    descripcion: 'Compra árboles frutales de clima templado a frío en Colombia: manzano, pera, durazno, ciruela, uchuva, tomate de árbol, feijoa y más. Envío a toda Colombia.',
    h1: 'Árboles frutales de clima templado a frío',
    intro: [
      'Si vives en tierras de altura, como la sabana de Bogotá, el oriente de Antioquia o el altiplano nariñense, estos son los frutales que mejor se adaptan: manzano, pera, durazno, ciruela, cereza castilla o capulín, uchuva, tomate de árbol, papayuela, feijoa, gulupa, granadilla y curuba.',
      'Son plantas que agradecen los días frescos y las noches frías. En cada ficha puedes ver la altura recomendada, la luz, el riego y el tiempo aproximado hasta la primera cosecha.',
    ],
    preguntas: [
      { pregunta: '¿Qué frutales se dan en clima frío en Colombia?', respuesta: 'Manzana, pera, durazno, ciruela, cereza castilla o capulín, uchuva, tomate de árbol, papayuela, feijoa, gulupa, granadilla, curuba y los berries, como el arándano y la mora.' },
      { pregunta: '¿Un manzano da fruto en Colombia?', respuesta: 'Sí, en zonas de clima templado a frío y con la variedad adecuada. Las fichas de manzana indican la altura recomendada para cada variedad.' },
      { pregunta: '¿Se pueden sembrar en maceta?', respuesta: 'Algunos, como la uchuva y la feijoa, se adaptan a macetas grandes; los árboles de pepa dan mejor resultado sembrados en el suelo.' },
      ENVIO,
    ],
  },
  berries: {
    titulo: 'Plantas de Arándano, Frambuesa, Mora y Fresa – Berries',
    descripcion: 'Compra plantas de arándano Biloxi y Emerald, frambuesa, mora sin espinas, fresa y agraz. Berries de clima frío con envío a toda Colombia y garantía de plantas vivas.',
    h1: 'Plantas de arándano, frambuesa, mora y fresa',
    intro: [
      'Los berries son frutas pequeñas y muy apreciadas: arándano (blueberry), frambuesa, mora, fresa y agraz o mortiño. Se dan bien en clima frío y de altura, y varios pueden cultivarse en maceta, por eso son una buena puerta de entrada a la fruticultura en casa.',
      'Tenemos arándanos de las variedades Biloxi y Emerald, frambuesa roja, mora sin espinas, fresa gigante y kits que combinan varias plantas. Cada ficha trae la altura recomendada, el riego y el tiempo aproximado hasta la primera cosecha.',
    ],
    preguntas: [
      { pregunta: '¿Qué arándano elegir, Biloxi o Emerald?', respuesta: 'Ambas son variedades adaptadas a nuestro clima de altura. Si tienes espacio, un kit con las dos permite polinización cruzada y suele mejorar la producción.' },
      { pregunta: '¿Los arándanos se pueden cultivar en maceta?', respuesta: 'Sí. Necesitan un sustrato ácido y con buen drenaje, riego constante sin encharcar y mucha luz.' },
      { pregunta: '¿A qué altura se dan los berries?', respuesta: 'La mayoría prefiere clima frío o templado. Revisa en cada ficha el rango de altura recomendado.' },
      ENVIO,
    ],
  },
  citricos: {
    titulo: 'Árboles Cítricos: Limón Tahití, Mandarina, Naranja, Kumquat',
    descripcion: 'Compra árboles cítricos en Colombia: limón Tahití, mandarina israelita, naranja, toronja y kumquat. Envío a toda Colombia con garantía de plantas vivas.',
    h1: 'Árboles cítricos de limón, mandarina, naranja y más',
    intro: [
      'Los cítricos son de los frutales más agradecidos para el patio o la finca: producen buena parte del año y se adaptan a muchos climas. Aquí encuentras limón Tahití, mandarina israelita, naranja ombligona roja, toronja y kumquat, el cítrico que se come con cáscara.',
      'Siémbralos a pleno sol, en un suelo con buen drenaje. En cada ficha verás el clima recomendado, el riego y el tamaño de la planta al recibirla.',
    ],
    preguntas: [
      { pregunta: '¿Qué cítricos tienen disponibles?', respuesta: 'Limón Tahití, mandarina israelita, naranja ombligona roja, toronja y kumquat. El catálogo puede cambiar según disponibilidad.' },
      { pregunta: '¿Un limón Tahití se puede sembrar en maceta?', respuesta: 'Sí, en una maceta grande con buen drenaje, a pleno sol y con fertilización regular, aunque sembrado en el suelo suele producir más.' },
      { pregunta: '¿Qué es un kumquat?', respuesta: 'Es un cítrico pequeño y comestible con cáscara, de sabor dulce en la piel y ácido en la pulpa. También se usa como planta ornamental.' },
      ENVIO,
    ],
  },
  suculentas: {
    titulo: 'Suculentas y Cactus: Kits, Plantas de Colección y Materas',
    descripcion: 'Compra suculentas y cactus en Colombia: kits de 12 en bandeja para recordatorios, plantas de colección, haworthia, semillas y materas. Envío a toda Colombia.',
    h1: 'Suculentas y cactus',
    intro: [
      'Las suculentas y los cactus guardan agua en sus hojas y tallos, por eso necesitan muy poco mantenimiento. Son ideales para interior, balcones, regalos y recordatorios de eventos. Tenemos kits de 12 suculentas en bandeja, plantas de colección, haworthia, cactus exóticos, semillas y materas colgantes.',
      'El error más común es el exceso de agua: riega solo cuando el sustrato esté completamente seco y asegúrate de que la matera drene bien. Lee nuestra guía de riego de suculentas para aprender a hacerlo.',
    ],
    preguntas: [
      { pregunta: '¿Cada cuánto se riegan las suculentas?', respuesta: 'Solo cuando el sustrato esté completamente seco. En la mayoría de casos es cada una a dos semanas, pero depende del clima, la luz y la matera.' },
      { pregunta: '¿Sirven los kits como recordatorios?', respuesta: 'Sí, los kits de 12 suculentas en bandeja se usan mucho para recordatorios de bodas, cumpleaños y eventos.' },
      { pregunta: '¿Necesitan mucha luz?', respuesta: 'La mayoría prefiere buena luz con algo de sol directo suave; en interior, cerca de una ventana luminosa.' },
      ENVIO,
    ],
  },
  agroinsumos: {
    titulo: 'Agroinsumos: Humus de Lombriz, Micorrizas y Sustratos',
    descripcion: 'Compra humus de lombriz, micorrizas, sustrato de fibra de coco y cascarilla de arroz para tus cultivos y macetas. Envío a toda Colombia.',
    h1: 'Humus de lombriz, micorrizas y sustratos',
    intro: [
      'Un buen suelo es la mitad del cultivo. Aquí encuentras humus de lombriz como abono orgánico, micorrizas en polvo para estimular las raíces, y sustratos como la fibra de coco y la cascarilla de arroz para preparar macetas, semilleros y camas de cultivo.',
      'Si estás sembrando frutales, lee nuestra guía sobre fertilización orgánica de árboles frutales.',
    ],
    preguntas: [
      { pregunta: '¿Para qué sirve el humus de lombriz?', respuesta: 'Es un abono orgánico que mejora la estructura del suelo, aporta nutrientes y favorece la actividad de los microorganismos. Se mezcla con la tierra o se aplica alrededor de la planta.' },
      { pregunta: '¿Qué hacen las micorrizas?', respuesta: 'Son hongos beneficiosos que se asocian a las raíces y ayudan a la planta a absorber agua y nutrientes; se usan como bioestimulante radicular.' },
      ENVIO,
    ],
  },
  especias: {
    titulo: 'Plantas de Especias y Aromáticas: Pimienta Negra y Laurel',
    descripcion: 'Compra plantas de especias y aromáticas para sembrar: pimienta negra, laurel y más. Envío a toda Colombia con garantía de plantas vivas.',
    h1: 'Plantas de especias y aromáticas',
    intro: [
      'Cultivar tus propias especias es posible. Tenemos plantas de pimienta negra y laurel, aromáticas que se dan bien en macetas grandes o en la huerta, según el clima.',
      'Cada ficha indica la altura recomendada, el riego y el tiempo aproximado hasta la primera cosecha.',
    ],
    preguntas: [
      { pregunta: '¿Se puede cultivar pimienta negra en Colombia?', respuesta: 'Sí, en zonas de clima cálido y húmedo. La ficha de la planta indica la altura recomendada y los cuidados.' },
      ENVIO,
    ],
  },
  otros: {
    titulo: 'Otros productos',
    descripcion: 'Pedidos y servicios especiales del vivero.',
    h1: 'Otros productos',
    intro: [],
    preguntas: [],
    noindex: true,
  },
};
