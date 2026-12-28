import { QUOTE_BRAND, QUOTE_ASSET_FILES, QUOTE_SHEET_WIDTH_PX } from "./quote-config.mjs";

export function escHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function escAttr(value) {
  return escHtml(value).replace(/'/g, "&#39;");
}

export function quoteMoney(n) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(n) || 0);
}

const IMAGE_URL_RE = /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i;

export function normalizeQuoteAssetBase(assetBase = "./") {
  return assetBase.endsWith("/") ? assetBase : `${assetBase}/`;
}

export function resolveProductImageUrl(sale, assetBase = "./") {
  const base = normalizeQuoteAssetBase(assetBase);
  const fallback = `${base}${QUOTE_ASSET_FILES.productDefault}`;
  const compra = String(sale?.compra ?? "").trim();
  if (!compra) return fallback;
  const pathOnly = compra.split("?")[0];
  if (IMAGE_URL_RE.test(compra) || IMAGE_URL_RE.test(pathOnly)) return compra;
  return fallback;
}

/** Campos ya formateados para plantilla y mensajes. */
export function getQuoteDisplayFields(sale, assetBase = "./") {
  const base = normalizeQuoteAssetBase(assetBase);
  return {
    logoUrl: `${base}${QUOTE_ASSET_FILES.logo}`,
    productImg: resolveProductImageUrl(sale, assetBase),
    clientName: clientFirstName(sale?.cliente?.nombre),
    producto: String(sale?.producto ?? "Producto").trim(),
    inicial: quoteMoney(sale?.inicial),
    plan: formatPlanPagos(sale),
    cuota: quoteMoney(sale?.cuota),
    cotId: sale?.id ?? "—",
  };
}

export function clientFirstName(nombre) {
  const part = String(nombre ?? "")
    .trim()
    .split(/\s+/)[0];
  if (!part) return "CLIENTE";
  return part.toLocaleUpperCase("es-CO");
}

const PERIODO_ADJECTIVE = {
  Mensual: "mensuales",
  Quincenal: "quincenales",
  Semanal: "semanales",
  Contado: "contado",
};

export function formatPlanPagos(sale) {
  const n = Math.max(Number(sale?.num_cuotas) || 1, 1);
  const periodo = String(sale?.periodo_pago ?? "Mensual");
  if (periodo === "Contado") return "Pago de contado";
  const adj = PERIODO_ADJECTIVE[periodo] || periodo.toLowerCase();
  return `${n} cuotas ${adj}`;
}

function footerIconSvg(kind) {
  const common =
    'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#b8860b" stroke-width="1.5"';
  if (kind === "seal") {
    return `<svg ${common}><circle cx="12" cy="12" r="9"/><path d="M8 12l2.5 2.5L16 9"/></svg>`;
  }
  if (kind === "shield") {
    return `<svg ${common}><path d="M12 3l8 3v6c0 5-3.5 9-8 9s-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>`;
  }
  if (kind === "heart") {
    return `<svg ${common}><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z"/></svg>`;
  }
  return `<svg ${common}><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg>`;
}

export function quoteStylesCss() {
  const w = QUOTE_SHEET_WIDTH_PX;
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; }
    body {
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: #d8d2c8;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 12px 12px 24px;
      min-height: 100%;
    }
    .quote-sheet {
      width: ${w}px;
      max-width: 100%;
      background: linear-gradient(165deg, #faf8f4 0%, #f0ebe3 45%, #e8dfd0 100%);
      position: relative;
      overflow: hidden;
      color: #2c2c2c;
      box-shadow: 0 6px 24px rgba(0,0,0,.14);
      border-radius: 12px;
    }
    .quote-sheet::before {
      content: "";
      position: absolute;
      inset: 0;
      background-image:
        radial-gradient(circle at 8% 12%, rgba(201,162,39,.18) 0 2px, transparent 3px),
        radial-gradient(circle at 92% 8%, rgba(201,162,39,.22) 0 3px, transparent 4px),
        radial-gradient(circle at 75% 88%, rgba(201,162,39,.14) 0 2px, transparent 3px);
      pointer-events: none;
    }
    .quote-inner { position: relative; padding: 16px 14px 14px; display: flex; flex-direction: column; gap: 12px; }
    .quote-cot-badge {
      position: absolute; top: 10px; right: 10px; z-index: 3;
      background: linear-gradient(135deg, #1e3a5f 0%, #2c5282 100%);
      color: #fff; padding: 5px 10px; border-radius: 8px;
      font-size: 11px; font-weight: 800; letter-spacing: .04em;
      box-shadow: 0 2px 8px rgba(30,58,95,.35);
    }
    .quote-cot-badge span { font-weight: 600; font-size: 8px; opacity: .9; display: block; line-height: 1.1; }
    .quote-header { display: flex; align-items: center; gap: 10px; padding-right: 72px; }
    .quote-logo { width: 64px; height: 64px; object-fit: contain; flex-shrink: 0; border-radius: 50%; }
    .quote-brand-block { flex: 1; min-width: 0; }
    .quote-brand {
      font-size: 22px; font-weight: 800; letter-spacing: .06em; line-height: 1.05;
      background: linear-gradient(180deg, #d4af37 0%, #a67c00 100%);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    .quote-tagline { font-size: 8px; color: #5a5348; margin-top: 2px; letter-spacing: .02em; line-height: 1.2; }
    .quote-name-pill {
      display: block; width: 100%; text-align: center; padding: 8px 12px;
      border: 2px solid #c9a227; border-radius: 6px;
      font-size: 14px; font-weight: 700; letter-spacing: .14em; color: #1a1a1a;
      background: rgba(255,255,255,.65);
    }
    .quote-subtitle { font-size: 10px; font-weight: 600; color: #444; text-align: center; letter-spacing: .02em; }
    .quote-product-hero {
      height: 200px; padding: 10px; background: #fff; border-radius: 10px;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden;
    }
    .quote-product-img {
      max-width: 100%; max-height: 100%; width: auto; height: auto;
      object-fit: contain; object-position: center; display: block;
    }
    .quote-product-desc {
      padding: 10px 12px; background: #e5d9c8; border-radius: 10px;
      font-size: 11px; line-height: 1.35; font-weight: 700; color: #2a2520; text-align: center;
    }
    .quote-pricing { display: flex; flex-direction: column; gap: 7px; }
    .quote-pricing-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
    }
    .quote-script {
      font-family: "Segoe Script", "Brush Script MT", cursive; font-size: 15px; color: #3d3d3d;
      text-align: center; line-height: 1.2; margin: 2px 0 6px;
    }
    .quote-metric {
      background: linear-gradient(180deg, #ffffff 0%, #faf7f1 100%);
      border-radius: 12px; padding: 10px 8px 12px; text-align: center;
      border: 1px solid #e8e0d4; box-shadow: 0 2px 10px rgba(0,0,0,.07);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 5px; min-height: 78px;
    }
    .quote-metric--wide { grid-column: 1 / -1; min-height: 64px; padding: 10px 12px; }
    .quote-metric--accent {
      border-color: #c9a227;
      background: linear-gradient(180deg, #fffef8 0%, #f5ecd8 100%);
      box-shadow: 0 3px 12px rgba(166,124,0,.15);
    }
    .quote-metric__icon { line-height: 0; opacity: .9; margin-top: 2px; }
    .quote-metric__icon svg { width: 18px; height: 18px; display: block; }
    .quote-metric__label {
      font-size: 8px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
      color: #6b6560; line-height: 1.2;
    }
    .quote-metric__value {
      font-size: 19px; font-weight: 800; color: #141414; line-height: 1.05;
      letter-spacing: -.02em;
    }
    .quote-metric--accent .quote-metric__value {
      font-size: 21px; color: #7a5c00;
    }
    .quote-metric--wide .quote-metric__value {
      font-size: 16px; font-weight: 800; letter-spacing: 0;
    }
    .quote-footer-wrap {
      background: rgba(255,255,255,.92); border-radius: 10px;
      border: 1px solid #ebe6dc; overflow: hidden;
    }
    .quote-footer {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;
      padding: 8px 4px; align-items: start;
    }
    .quote-footer-secure {
      background: linear-gradient(135deg, #1e3a5f 0%, #2c5282 100%);
      color: #fff; padding: 8px 10px; text-align: center;
      font-size: 8px; font-weight: 700; letter-spacing: .1em;
      display: flex; align-items: center; justify-content: center; gap: 6px;
    }
    .quote-footer-secure svg { width: 16px; height: 16px; flex-shrink: 0; }
    .quote-footer-item {
      text-align: center; font-size: 6px; font-weight: 700; color: #444;
      letter-spacing: .01em; line-height: 1.2; padding: 0 1px;
    }
    .quote-footer-item svg {
      display: block; margin: 0 auto 3px; width: 16px; height: 16px;
    }
    @media print {
      body { padding: 0; background: #fff; }
      .quote-sheet { box-shadow: none; border-radius: 0; }
    }
  `;
}

function metricCard(iconPath, label, value, options = {}) {
  const classes = ["quote-metric"];
  if (options.wide) classes.push("quote-metric--wide");
  if (options.accent) classes.push("quote-metric--accent");
  return `<div class="${classes.join(" ")}">
    <span class="quote-metric__label">${escHtml(label)}</span>
    <span class="quote-metric__value">${escHtml(value)}</span>
    <div class="quote-metric__icon" aria-hidden="true">${iconPath}</div>
  </div>`;
}

export function quotePreviewHostCss() {
  return `
    .quote-preview-host {
      max-height: min(70vh, 640px); overflow: auto;
      background: #d8d2c8; border-radius: 8px; margin-bottom: 0.75rem;
    }
    .quote-preview-stage { display: flex; justify-content: center; padding: 8px 4px; }
    .quote-preview-stage .quote-sheet { box-shadow: 0 4px 20px rgba(0,0,0,.12); }
  `;
}

const PRICING_METRICS = [
  { key: "inicial", label: "Inicial", icon: "wallet" },
  { key: "cuota", label: "Valor por cuota", icon: "dollar", accent: true },
  { key: "plan", label: "Plan de pagos", icon: "cal", wide: true },
];

const METRIC_ICONS = {
  wallet: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#a67c00"><path d="M21 7h-2V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1h2a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1zm-1 10H5V6h14v11zm-2-5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/></svg>`,
  cal: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#a67c00"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>`,
  dollar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#a67c00"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.18 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.66 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg>`,
};

const ICON_SHIELD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#ffffff"><path d="M12 2L4 5v6c0 5.5 3.5 10 8 11 4.5-1 8-5.5 8-11V5l-8-3z"/></svg>`;

export function buildQuoteSheetInnerHtml(sale, assetBase = "./") {
  const fields = getQuoteDisplayFields(sale, assetBase);
  const brand = QUOTE_BRAND;

  const metricsHtml = PRICING_METRICS.map((m) =>
    metricCard(METRIC_ICONS[m.icon], m.label, fields[m.key], { wide: m.wide, accent: m.accent }),
  ).join("");

  const footerHtml = brand.footerItems
    .map(
      (item) =>
        `<div class="quote-footer-item">${footerIconSvg(item.icon)}${escHtml(item.label)}</div>`,
    )
    .join("");

  return `<div class="quote-sheet" id="quote-sheet">
    <div class="quote-inner">
      <div class="quote-cot-badge"><span>Cot.</span>${escHtml(String(fields.cotId))}</div>
      <header class="quote-header">
        <img class="quote-logo" src="${escAttr(fields.logoUrl)}" alt="${escAttr(brand.name)}"/>
        <div class="quote-brand-block">
          <div class="quote-brand">${escHtml(brand.name)}</div>
          <div class="quote-tagline">${escHtml(brand.tagline)}</div>
        </div>
      </header>
      <div class="quote-name-pill">${escHtml(fields.clientName)}</div>
      <div class="quote-subtitle">${escHtml(brand.headline)}</div>
      <section class="quote-product-hero">
        <img class="quote-product-img" src="${escAttr(fields.productImg)}" alt="" crossorigin="anonymous"/>
      </section>
      <div class="quote-product-desc">${escHtml(fields.producto)}</div>
      <section class="quote-pricing">
        <p class="quote-script">${escHtml(brand.scriptLine)}</p>
        <div class="quote-pricing-grid">${metricsHtml}</div>
      </section>
      <footer class="quote-footer-wrap">
        <div class="quote-footer">${footerHtml}</div>
        <div class="quote-footer-secure">${ICON_SHIELD}${escHtml(brand.secureLine)}</div>
      </footer>
    </div>
  </div>`;
}

/**
 * @param {object} sale
 * @param {{ assetBase?: string }} [options]
 */
export function buildQuoteHtml(sale, options = {}) {
  const assetBase = options.assetBase ?? "./";
  const brand = QUOTE_BRAND;
  const { cotId } = getQuoteDisplayFields(sale, assetBase);
  const sheet = buildQuoteSheetInnerHtml(sale, assetBase);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${escHtml(brand.name)} — Cotización ${escHtml(String(cotId))}</title>
  <style>${quoteStylesCss()}</style>
</head>
<body>
  ${sheet}
</body>
</html>`;
}

export function buildWhatsAppMessage(sale) {
  const f = getQuoteDisplayFields(sale);
  return [
    `Hola ${f.clientName}, te comparto tu cotización con ${QUOTE_BRAND.name}:`,
    "",
    f.producto ? `Producto: ${f.producto}` : "",
    `Inicial: ${f.inicial}`,
    `Plan: ${f.plan}`,
    `Valor cuota: ${f.cuota}`,
    `Cotización N° ${f.cotId}`,
    "",
    "¿Te ayudo con alguna duda?",
  ]
    .filter(Boolean)
    .join("\n");
}