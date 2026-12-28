import { QUOTE_BRAND } from "./quote-config.mjs";
import { clientFirstName, quoteMoney } from "./quote-template.mjs";

export function formatDateEsCo(ymd) {
  const raw = String(ymd ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "—";
  const [y, m, d] = raw.split("-");
  return `${d}/${m}/${y}`;
}

/** Cuotas financiadas del plan (0 = inicial, 1…N = cuotas). */
function planInstallmentCount(sale) {
  return Math.max(Number(sale?.num_cuotas) || 1, 1);
}

function installmentPaidOnDate(sale, fechaPago) {
  const day = String(fechaPago ?? "").slice(0, 10);
  const onDay = (sale?.cuotas || []).filter(
    (c) => c.estado === "pagada" && String(c.fecha_pago ?? "").slice(0, 10) === day,
  );
  if (onDay.length) {
    return onDay.sort((a, b) => b.numero_cuota - a.numero_cuota)[0];
  }
  const pagadas = (sale?.cuotas || []).filter((c) => c.estado === "pagada");
  return pagadas.sort((a, b) => b.numero_cuota - a.numero_cuota)[0] || null;
}

function formatInstallmentRef(cuota, sale) {
  const n = Number(cuota?.numero_cuota);
  const total = planInstallmentCount(sale);
  return `cuota ${n} de ${total}`;
}

function nextDueInfo(sale) {
  const unpaid = [...(sale?.cuotas || [])]
    .filter((c) => c.estado !== "pagada")
    .sort((a, b) => a.numero_cuota - b.numero_cuota);
  const next = unpaid[0];
  if (next) {
    const fecha = formatDateEsCo(next.fecha_vencimiento);
    const ref = `cuota ${next.numero_cuota}`;
    return fecha !== "—" ? { fecha, ref } : null;
  }
  const legacy = sale?.proximo_vencimiento;
  if (legacy && Number(sale?.pendiente) > 0) {
    const n = sale.proximo_vencimiento_numero;
    const ref = n != null ? `cuota ${n}` : "próxima cuota";
    return { fecha: formatDateEsCo(legacy), ref };
  }
  return null;
}

/**
 * @param {object} sale venta actualizada tras el cobro
 * @param {{ monto: number, fecha_pago: string }} payment cobro registrado
 */
export function buildPaymentWhatsAppMessage(sale, payment) {
  const nombre = clientFirstName(sale?.cliente?.nombre);
  const monto = quoteMoney(payment?.monto);
  const fecha = formatDateEsCo(payment?.fecha_pago);
  const inst = installmentPaidOnDate(sale, payment?.fecha_pago);
  const cuotaTxt = inst
    ? formatInstallmentRef(inst, sale)
    : "tu abono";

  const lines = [
    `Hola ${nombre}, ${QUOTE_BRAND.name} confirmó tu pago:`,
    "",
    `Registramos ${monto} el ${fecha}.`,
    `Corresponde a la ${cuotaTxt}.`,
  ];

  const next = nextDueInfo(sale);
  if (next) {
    lines.push(`Tu próximo pago (${next.ref}) vence el ${next.fecha}.`);
  } else if (Number(sale?.pendiente) <= 0) {
    lines.push("Quedaste al día: no tienes pagos pendientes.");
  }

  lines.push("", "¡Muchas gracias por tu confianza!");
  return lines.join("\n");
}