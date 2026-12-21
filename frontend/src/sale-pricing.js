import { computeSalePricing, effectiveNumCuotas } from "./pricing.js";
import { pricingSummaryText } from "./format.js";

const PRICING_INPUT_IDS = ["valor", "porcentaje", "inicial", "numCuotas", "periodoPago"];

function syncContadoFields(root) {
  const periodo = root.querySelector("#periodoPago")?.value || "Mensual";
  const numEl = root.querySelector("#numCuotas");
  if (!numEl) return;
  if (periodo === "Contado") {
    numEl.value = "1";
    numEl.disabled = true;
  } else {
    numEl.disabled = false;
  }
}

export function readSalePricingPayload(root) {
  const periodo_pago = root.querySelector("#periodoPago")?.value || "Mensual";
  return {
    valor: Number(root.querySelector("#valor")?.value || 0),
    porcentaje: Number(root.querySelector("#porcentaje")?.value || 0),
    inicial: Number(root.querySelector("#inicial")?.value || 0),
    num_cuotas: effectiveNumCuotas(periodo_pago, root.querySelector("#numCuotas")?.value || 1),
    periodo_pago,
  };
}

/** Live pricing preview for new-sale and edit-sale forms. */
export function wireSalePricingPreview(root) {
  const update = () => {
    syncContadoFields(root);
    const p = computeSalePricing(readSalePricingPayload(root));
    const el = root.querySelector("#preview");
    if (el) el.textContent = pricingSummaryText(p);
    return p;
  };
  root.addEventListener("input", (e) => {
    if (PRICING_INPUT_IDS.includes(e.target.id)) update();
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "periodoPago") update();
  });
  update();
  return update;
}
