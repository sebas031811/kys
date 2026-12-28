/** KS FINANCIA branding for quotation flyer (shared: frontend + Supabase). */
export const QUOTE_BRAND = {
  name: "KS FINANCIA",
  tagline: "HAZ REALIDAD LO QUE QUIERES",
  headline: "ESTA ES TU COTIZACIÓN PERSONALIZADA",
  scriptLine: "En cuotas, ¡ES POSIBLE!",
  secureLine: "FÁCIL, RÁPIDO Y SEGURO",
  whatsapp: "+573002683732",
  email: "kyscred@gmail.com",
  address: "Itagüí, Antioquia",
  footerItems: [
    { label: "PRODUCTO 100% ORIGINAL", icon: "seal" },
    { label: "GARANTÍA OFICIAL", icon: "shield" },
    { label: "ATENCIÓN PERSONALIZADA", icon: "heart" },
    { label: "PLANES ACCESIBLES", icon: "card" },
  ],
};

const QUOTE_LOGO_FILE = "cotizacion/logo.jpeg";

export const QUOTE_ASSET_FILES = {
  logo: QUOTE_LOGO_FILE,
  productDefault: QUOTE_LOGO_FILE,
};

/** Ancho lógico del flyer (vista celular). */
export const QUOTE_SHEET_WIDTH_PX = 390;

/** Ancho objetivo del PNG (WhatsApp / redes). */
export const QUOTE_PNG_EXPORT_WIDTH_PX = 1080;

export const QUOTE_PNG_EXPORT_RATIO = QUOTE_PNG_EXPORT_WIDTH_PX / QUOTE_SHEET_WIDTH_PX;