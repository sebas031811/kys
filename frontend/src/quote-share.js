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

function dataUrlToPngFile(dataUrl, saleId) {
  const b64 = dataUrl.split(",")[1];
  if (!b64) throw new Error("No se pudo generar la imagen.");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const name = `ks-cotizacion-${saleId ?? "nueva"}.png`;
  return new File([bytes], name, { type: "image/png" });
}

async function createQuotePngFile(sale, sheetFromPreview = null) {
  const dataUrl = await createQuotePngDataUrl(sale, sheetFromPreview);
  return dataUrlToPngFile(dataUrl, sale?.id);
}

export function canShareQuotePng() {
  if (!navigator.share) return false;
  try {
    const probe = new File([new Uint8Array([0])], "probe.png", { type: "image/png" });
    return navigator.canShare?.({ files: [probe] }) === true;
  } catch {
    return false;
  }
}

/** Menú nativo del celular (WhatsApp, archivos, etc.). */
export async function shareQuotePng(sale, sheetFromPreview = null) {
  const file = await createQuotePngFile(sale, sheetFromPreview);
  if (!navigator.share) {
    throw new Error("Tu navegador no permite compartir archivos. Prueba Descargar en PC.");
  }
  const title = `Cotización KS ${sale?.id ?? ""}`.trim();
  const candidates = [
    { files: [file], title, text: buildWhatsAppMessage(sale) },
    { files: [file], title },
    { files: [file] },
  ];
  for (const payload of candidates) {
    if (!navigator.canShare || navigator.canShare(payload)) {
      await navigator.share(payload);
      return;
    }
  }
  throw new Error("No se puede compartir la imagen desde este navegador.");
}

export async function downloadQuotePng(sale, sheetFromPreview = null) {
  const file = await createQuotePngFile(sale, sheetFromPreview);
  const url = URL.createObjectURL(file);
  try {
    const link = document.createElement("a");
    link.download = file.name;
    link.href = url;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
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
  const shareAvail = canShareQuotePng();
  const shareBtn = shareAvail
    ? `<button type="button" id="quoteShareImgBtn">Compartir imagen</button>`
    : "";
  const hint = shareAvail
    ? "En celular usa «Compartir imagen» para enviar por WhatsApp o guardar. «Enviar por WhatsApp» solo manda el texto."
    : "WhatsApp abre el chat con el mensaje. «Descargar imagen» funciona mejor en computador.";
  return `<div id="quotePreviewRoot"></div>
    <div class="quote-share-bar">
      <label>Celular cliente<input id="quoteWaPhone" type="tel" placeholder="3001234567" value="${escAttr(defaultPhone)}"/></label>
      <div class="detail-actions quote-share-actions">
        ${shareBtn}
        <button type="button" class="${shareAvail ? "secondary" : ""}" id="quoteDlBtn">Descargar imagen</button>
        <button type="button" class="secondary" id="quoteWaBtn">Enviar por WhatsApp</button>
      </div>
      <p class="muted quote-share-hint">${hint}</p>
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

  const setBusy = (busy) => {
    body.querySelectorAll(".quote-share-actions button").forEach((b) => {
      b.disabled = busy;
    });
  };

  const shareImgBtn = body.querySelector("#quoteShareImgBtn");
  if (shareImgBtn) {
    shareImgBtn.onclick = async () => {
      errEl.textContent = "";
      setBusy(true);
      try {
        await shareQuotePng(sale, sheetEl);
      } catch (e) {
        if (e?.name === "AbortError") return;
        errEl.textContent = e.message || "No se pudo compartir.";
      } finally {
        setBusy(false);
      }
    };
  }

  body.querySelector("#quoteDlBtn").onclick = async () => {
    errEl.textContent = "";
    setBusy(true);
    try {
      await downloadQuotePng(sale, sheetEl);
    } catch (e) {
      if (canShareQuotePng()) {
        errEl.textContent = `${e.message || "No se pudo descargar."} Prueba «Compartir imagen».`;
      } else {
        errEl.textContent = e.message;
      }
    } finally {
      setBusy(false);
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