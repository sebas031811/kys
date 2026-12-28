import {
  buildQuoteHtml,
  buildQuoteSheetInnerHtml,
  buildWhatsAppMessage,
  quotePreviewHostCss,
  quoteStylesCss,
} from "@kys/shared/quote-template.mjs";
import { QUOTE_PNG_EXPORT_RATIO, QUOTE_SHEET_WIDTH_PX } from "@kys/shared/quote-config.mjs";
import { openModal, closeModal, modalBody } from "./modal.js";
import { escAttr } from "./format.js";

function quoteAssetBase() {
  const base = import.meta.env.BASE_URL || "./";
  return base.endsWith("/") ? base : `${base}/`;
}

export function normalizeCoPhone(input) {
  const digits = String(input ?? "").replace(/\D/g, "");
  if (digits.startsWith("57") && digits.length === 12) return digits;
  if (digits.length === 10 && digits.startsWith("3")) return `57${digits}`;
  if (digits.length >= 10) return digits;
  return "";
}

export function openWhatsApp(phoneDigits, text) {
  const phone = normalizeCoPhone(phoneDigits);
  if (!phone) throw new Error("Ingresa un celular válido (10 dígitos, Colombia).");
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function waitImages(container) {
  const imgs = [...container.querySelectorAll("img")];
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise((resolve) => {
          if (img.complete) resolve();
          else {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }
        }),
    ),
  );
}

async function renderQuoteSheetInIframe(sale) {
  const html = buildQuoteHtml(sale, { assetBase: quoteAssetBase() });
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${QUOTE_SHEET_WIDTH_PX}px;pointer-events:none;z-index:-1;`;
  const frame = document.createElement("iframe");
  frame.style.cssText = `width:${QUOTE_SHEET_WIDTH_PX}px;height:1100px;border:0;`;
  host.appendChild(frame);
  document.body.appendChild(host);

  try {
    const doc = frame.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const sheet = doc.getElementById("quote-sheet");
    if (!sheet) throw new Error("No se pudo generar la cotización.");
    await waitImages(sheet);
    return { sheet, cleanup: () => host.remove() };
  } catch (e) {
    host.remove();
    throw e;
  }
}

async function sheetToPngDataUrl(sheetEl) {
  const { toPng } = await import("html-to-image");
  return toPng(sheetEl, {
    pixelRatio: QUOTE_PNG_EXPORT_RATIO,
    cacheBust: true,
    skipFonts: false,
  });
}

async function createQuotePngDataUrl(sale, sheetFromPreview = null) {
  if (sheetFromPreview) {
    await waitImages(sheetFromPreview);
    try {
      return await sheetToPngDataUrl(sheetFromPreview);
    } catch {
      /* fallback: iframe sin imagen externa */
    }
  }

  let ctx = await renderQuoteSheetInIframe(sale);
  try {
    try {
      return await sheetToPngDataUrl(ctx.sheet);
    } catch {
      ctx.cleanup();
      ctx = await renderQuoteSheetInIframe({ ...sale, compra: null });
      return await sheetToPngDataUrl(ctx.sheet);
    }
  } finally {
    ctx.cleanup();
  }
}

export async function downloadQuotePng(sale, sheetFromPreview = null) {
  const dataUrl = await createQuotePngDataUrl(sale, sheetFromPreview);
  const link = document.createElement("a");
  link.download = `ks-cotizacion-${sale?.id ?? "nueva"}.png`;
  link.href = dataUrl;
  link.click();
  return dataUrl;
}

function ensureQuotePreviewStyles() {
  const styleId = "kys-quote-preview-style";
  if (document.getElementById(styleId)) return;
  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = quoteStylesCss() + quotePreviewHostCss();
  document.head.appendChild(style);
}

function mountQuotePreview(host, sale) {
  ensureQuotePreviewStyles();
  host.classList.add("quote-preview-host");
  const stage = document.createElement("div");
  stage.className = "quote-preview-stage";
  stage.innerHTML = buildQuoteSheetInnerHtml(sale, quoteAssetBase());
  host.replaceChildren(stage);
  return stage.querySelector("#quote-sheet");
}

function quoteShareModalHtml(defaultPhone) {
  return `<div id="quotePreviewRoot"></div>
    <div class="quote-share-bar">
      <label>Celular cliente<input id="quoteWaPhone" type="tel" placeholder="3001234567" value="${escAttr(defaultPhone)}"/></label>
      <div class="detail-actions">
        <button type="button" id="quoteDlBtn">Descargar imagen</button>
        <button type="button" class="secondary" id="quoteWaBtn">Enviar por WhatsApp</button>
      </div>
      <p class="muted quote-share-hint">WhatsApp abre el chat con el mensaje. Descarga la imagen si quieres adjuntar el formato visual.</p>
      <p class="error" id="quoteShareErr"></p>
    </div>`;
}

/** Vista previa con descarga y WhatsApp desde el detalle de venta/cotización. */
export function openQuoteClientPreview(sale) {
  openModal("Cotización cliente", quoteShareModalHtml(sale?.cliente?.telefono || ""));
  const body = modalBody();
  const previewRoot = body.querySelector("#quotePreviewRoot");
  const sheetEl = mountQuotePreview(previewRoot, sale);
  const errEl = body.querySelector("#quoteShareErr");
  const phoneEl = body.querySelector("#quoteWaPhone");

  body.querySelector("#quoteDlBtn").onclick = async () => {
    const btn = body.querySelector("#quoteDlBtn");
    btn.disabled = true;
    errEl.textContent = "";
    try {
      await downloadQuotePng(sale, sheetEl);
    } catch (e) {
      errEl.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };

  body.querySelector("#quoteWaBtn").onclick = () => {
    errEl.textContent = "";
    try {
      openWhatsApp(phoneEl.value, buildWhatsAppMessage(sale));
      closeModal();
    } catch (e) {
      errEl.textContent = e.message;
    }
  };
}