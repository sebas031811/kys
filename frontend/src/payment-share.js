import { buildPaymentWhatsAppMessage } from "@kys/shared/payment-message.mjs";
import { openModal, closeModal, modalBody } from "./modal.js";
import { escAttr, escHtml } from "./format.js";
import { normalizeCoPhone, openWhatsApp } from "./quote-share.js";

function paymentNotifyModalHtml(sale, payment, defaultPhone) {
  const text = buildPaymentWhatsAppMessage(sale, payment);
  return `<p class="muted">Confirma al cliente por WhatsApp que el cobro quedó registrado.</p>
    <label>Celular cliente<input id="payWaPhone" type="tel" placeholder="3001234567" value="${escAttr(defaultPhone)}"/></label>
    <textarea id="payWaPreview" rows="7" readonly>${escHtml(text)}</textarea>
    <div class="detail-actions">
      <button type="button" id="payWaSendBtn">Enviar por WhatsApp</button>
      <button type="button" class="secondary" id="payWaSkipBtn">Cerrar</button>
    </div>
    <p class="error" id="payWaErr"></p>`;
}

/** Tras registrar un cobro, ofrece enviar confirmación por WhatsApp. */
export function openPaymentNotifyModal(sale, payment) {
  const defaultPhone = sale?.cliente?.telefono || "";
  openModal("Avisar pago al cliente", paymentNotifyModalHtml(sale, payment, defaultPhone));
  const body = modalBody();
  const errEl = body.querySelector("#payWaErr");

  body.querySelector("#payWaSkipBtn").onclick = () => closeModal();
  body.querySelector("#payWaSendBtn").onclick = () => {
    errEl.textContent = "";
    try {
      const text = buildPaymentWhatsAppMessage(sale, payment);
      openWhatsApp(body.querySelector("#payWaPhone").value, text);
      closeModal();
    } catch (e) {
      errEl.textContent = e.message;
    }
  };
}