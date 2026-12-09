/**
 * Títulos para buscadores, por producto. Los nombres del catálogo vienen de Mercado Libre y casi siempre son una palabra
 * («Uchuva», «Granadilla»): Google no entiende de qué se trata ni para qué búsqueda mostrarla. Aquí cada ficha lleva el
 * nombre común que la gente escribe, el nombre científico y qué es (planta, árbol, kit, insumo).
 *
 * - `titulo`: sale en la pestaña, en Google y como título principal de la ficha. Sin la marca (la agrega el layout).
 * - `frase` (opcional): una frase propia para la descripción de Google, cuando la genérica de la categoría no alcanza.
 *
 * Un producto nuevo que no esté aquí usa el título generado por `lib/seo-producto.ts` a partir de su nombre y su
 * categoría; para afinarlo, agrégalo a esta lista.
 */
export interface SeoProducto {
  titulo: string;
  frase?: string;
}

export const SEO_PRODUCTOS: Record<string, SeoProducto> = {
  // --- Frutales exóticos de clima cálido
  MCO1769279063: { titulo: 'Granado Wonderful (Punica granatum) x2 – Planta de Granada', frase: 'Planta de granada Wonderful (granado) propagada por acodo, en pack de 2.' },
  MCO1634999953: { titulo: 'Fruta Milagrosa (Synsepalum dulcificum) x2 – Planta Exótica' },
  MCO1746628855: { titulo: 'Jabuticaba (Plinia cauliflora) x2 – Uva de Brasil, Planta Frutal' },
  MCO1848547905: { titulo: 'Macambo (Theobroma bicolor) x2 – Cacao Blanco, Planta Exótica' },
  MCO1848560519: { titulo: 'Caimito (Chrysophyllum cainito) x2 – Planta Frutal Tropical' },
  MCO1848560653: { titulo: 'Copoazú (Theobroma grandiflorum) x2 – Planta Amazónica' },
  MCO2988018400: { titulo: 'Rambután (Nephelium lappaceum) x2 – Planta Frutal Exótica' },
  MCO2988094512: { titulo: 'Pomarrosa (Syzygium jambos) x2 – Manzana de Agua' },
  MCO3080004834: { titulo: 'Mangostino (Garcinia mangostana) x3 – Planta Frutal Exótica' },
  MCO3492896894: { titulo: 'Yaca o Jackfruit (Artocarpus heterophyllus) x2 – Planta Frutal' },
  MCO3922043712: { titulo: 'Guanábana (Annona muricata) x2 – Planta Frutal Tropical' },
  MCO1711603059: { titulo: 'Mamoncillo (Melicoccus bijugatus) x2 – Plántulas de Quenepa' },
  MCO1670945229: { titulo: 'Araza (Eugenia stipitata) x2 – Guayaba Amazónica, Planta Frutal' },
  MCO1876262929: { titulo: 'Kit 6 Árboles Frutales Exóticos de Clima Cálido' },

  // --- Frutales de clima cálido
  MCO1634880323: { titulo: 'Guayaba Manzana (Psidium guajava) x2 – Planta Frutal' },
  MCO4114143924: { titulo: 'Guayaba Pera (Psidium guajava) x2 – Planta Frutal' },
  MCO1634947031: { titulo: 'Planta de Tamarindo (Tamarindus indica) x2' },
  MCO1636376249: { titulo: 'Acerola (Malpighia emarginata) x2 – Cereza de las Antillas' },
  MCO1662851471: { titulo: '5 Plantas de Café Supremo (Coffea arabica)' },
  MCO2920119430: { titulo: '10 Plantas de Café Castillo (Coffea arabica) – Variedad Resistente' },
  MCO3950868138: { titulo: 'Mango Tommy x2 – Árbol Frutal de Mango' },
  MCO3922043032: { titulo: 'Aguacate Papelillo x2 – Árbol de Aguacate' },
  MCO3950971162: { titulo: 'Aguacate Choquette x2 – Árbol de Aguacate' },
  MCO1711629755: { titulo: 'Planta de Granadilla (Passiflora ligularis) – Plántula' },
  MCO1656676441: { titulo: '5 Plantas de Gulupa (Passiflora edulis) – Maracuyá Morado' },
  MCO3052430206: { titulo: '5 Plantas de Maracuyá (Passiflora edulis)' },
  MCO3084808150: { titulo: '5 Plantas de Curuba (Passiflora tripartita)' },

  // --- Frutales de clima templado a frío
  MCO1649184215: { titulo: '5 Plantas de Tomate de Árbol (Solanum betaceum)' },
  MCO3052022470: { titulo: '5 Plantas de Papayuela (Vasconcellea pubescens)' },
  MCO3084393558: { titulo: 'Feijoa (Acca sellowiana) x2 – Planta Frutal de Clima Frío' },
  MCO1874827195: { titulo: 'Pera Triunfo de Viena x2 – Árbol Frutal de Clima Frío' },
  MCO1996920737: { titulo: 'Pera Ecuatoriana x2 – Árbol Frutal' },
  MCO1876011919: { titulo: 'Durazno Dorado x2 – Árbol Frutal de Clima Frío' },
  MCO1876111841: { titulo: 'Durazno Jarillo x2 – Árbol Frutal de Clima Frío' },
  MCO2000837271: { titulo: 'Manzana Royal Gala x2 – Árbol Frutal de Clima Frío' },
  MCO3778841074: { titulo: 'Manzana Ana x2 – Árbol Frutal de Clima Templado' },
  MCO3778461930: { titulo: 'Ciruela Fortuna x2 – Árbol Frutal Listo para Sembrar' },
  MCO3950868448: { titulo: 'Cereza Castilla o Capulín (Prunus serotina) – Frutal Andino' },
  MCO1711514317: { titulo: 'Planta de Uchuva (Physalis peruviana) – Plántula' },

  // --- Berries
  MCO2178557170: { titulo: '2 Plantas de Arándano Biloxi (Blueberry) – Frutal para Cultivo' },
  MCO1395952141: { titulo: '5 Plantas de Arándano Biloxi (Blueberry)' },
  MCO2776700012: { titulo: '5 Plantas de Arándano Emerald (Blueberry) – Fruta Jumbo' },
  MCO3096691270: { titulo: '2 Plantas de Arándano Emerald (Blueberry)' },
  MCO1662888207: { titulo: 'Kit 4 Arándanos Blueberry: 2 Biloxi + 2 Emerald' },
  MCO2802568626: { titulo: '3 Plantas de Frambuesa Roja (Rubus idaeus)' },
  MCO1711526927: { titulo: '5 Plantas de Mora sin Espinas – Frutal Productivo' },
  MCO2861914254: { titulo: '10 Plantas de Fresa Gigante – Para Maceta, Huerta o Balcón' },
  MCO1836152301: { titulo: 'Agraz o Mortiño (Vaccinium meridionale) x2 – Frutal de Altura' },
  MCO2855598586: { titulo: 'Kit de Berries: 2 Arándano Emerald + 2 Biloxi + 2 Frambuesa' },
  MCO1662737097: { titulo: 'Kit 8 Plantas de Berries – Frutales de Clima Frío' },

  // --- Cítricos
  MCO3510041552: { titulo: 'Limón Tahití (Citrus latifolia) x2 – Árbol Frutal' },
  MCO1711524477: { titulo: 'Naranja Ombligona Roja x2 – Árbol Cítrico' },
  MCO1711588857: { titulo: 'Toronja (Naranja Toronja Medicinal) x2 – Árbol Cítrico' },
  MCO3246870210: { titulo: 'Mandarina Israelita x2 – Árbol Cítrico' },
  MCO3493038750: { titulo: 'Kumquat (Naranja Kumquat) x2 – Cítrico Comestible con Cáscara' },

  // --- Especias y aromáticas
  MCO3951307196: { titulo: 'Pimienta Negra (Piper nigrum) x2 – Planta de Especia' },
  MCO2837662598: { titulo: 'Planta de Laurel Arbustivo – Aromática para Cocina y Jardín' },

  // --- Suculentas y cactus
  MCO1267117145: { titulo: 'Kit 12 Suculentas Exóticas en Bandeja – Recordatorios y Detalles' },
  MCO1715815664: { titulo: 'Kit 12 Suculentas Exóticas en Bandeja + Obsequio' },
  MCO1298407475: { titulo: 'Kit 12 Suculentas Variadas para Recordatorios y Regalos' },
  MCO967619947: { titulo: 'Kit 12 Suculentas en Bandeja – Plantas de Interior' },
  MCO1624172447: { titulo: '3 Cactus Exóticos de Colección – Plantas de Interior' },
  MCO1714726464: { titulo: 'Suculenta Premium de Colección – Plantas Raras' },
  MCO1714753104: { titulo: 'Suculentas de Colección Premium Especiales' },
  MCO1714779264: { titulo: 'Haworthia de Colección Premium – Suculenta de Interior' },
  MCO967195951: { titulo: 'Kit de Semillas de Suculentas Exóticas de Hoja' },
  MCO2872833538: { titulo: '3 Materas Colgantes – Macetas para Plantas de Interior' },

  // --- Agroinsumos
  MCO1599811897: { titulo: 'Humus de Lombriz 2 Galones – Abono Orgánico para Plantas' },
  MCO1628537397: { titulo: 'Humus de Lombriz 2 Litros – Fertilizante Orgánico' },
  MCO1628430943: { titulo: 'Micorrizas en Polvo 1 kg – Bioestimulante de Raíces' },
  MCO1628491841: { titulo: 'Micorrizas en Polvo 500 g – Bioestimulante de Raíces' },
  MCO1681439397: { titulo: 'Sustrato de Fibra de Coco por Bulto – Para Cultivos y Macetas' },
  MCO2983346178: { titulo: 'Sustrato de Fibra de Coco 10 Litros' },
  MCO1951823001: { titulo: 'Sustrato Cascarilla de Arroz por Bulto – Para Cultivos' },
  MCO2983405476: { titulo: 'Cascarilla de Arroz Cruda 15 Litros – Sustrato' },
};
