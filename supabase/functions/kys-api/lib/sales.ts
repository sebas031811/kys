import { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { computeSalePricing, effectiveNumCuotas, num, ventaPricingInput } from "./pricing.ts";
import { userOut } from "./auth.ts";
import {
  DEFAULT_PORCENTAJE_COMISION,
  computeCommissionSummary,
  readComisionPagadaUsuario,
} from "./commissions.ts";
import { syncSalePaymentsToCuotas, lastPaymentDatesBySale, lastPaymentDateForSale } from "./installments.ts";
import { rebuildInstallmentRows } from "./schedule.ts";

function clientOut(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    nombre: row.nombre,
    telefono: row.telefono ?? null,
    identificacion: row.identificacion ?? null,
    email: row.email ?? null,
    direccion: row.direccion ?? null,
    texto_cliente: row.texto_cliente ?? null,
    notas: row.notas ?? null,
  };
}

function nextUnpaidDue(cuotas: ReturnType<typeof installmentOut>[]) {
  const unpaid = [...cuotas]
    .filter((c) => c.estado !== "pagada")
    .sort((a, b) => a.numero_cuota - b.numero_cuota);
  const next = unpaid[0];
  if (!next) {
    return {
      proximo_vencimiento: null as string | null,
      proximo_vencimiento_estado: null as string | null,
      proximo_vencimiento_numero: null as number | null,
    };
  }
  return {
    proximo_vencimiento: next.fecha_vencimiento ? String(next.fecha_vencimiento) : null,
    proximo_vencimiento_estado: next.estado,
    proximo_vencimiento_numero: next.numero_cuota,
  };
}

function paymentOut(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    monto: num(row.monto),
    fecha_pago: row.fecha_pago ?? null,
    cuenta_cobro_id: row.cuenta_cobro_id ? Number(row.cuenta_cobro_id) : null,
    notas: row.notas ?? null,
  };
}

function installmentOut(row: Record<string, unknown>) {
  const st = String(row.estado ?? "pendiente");
  let estado = "pendiente";
  if (st === "pagada" || st === "paid") estado = "pagada";
  else if (st === "parcial" || st === "partial") estado = "parcial";
  return {
    id: Number(row.id),
    numero_cuota: Number(row.numero_cuota),
    monto: num(row.monto),
    fecha_vencimiento: row.fecha_vencimiento ?? null,
    fecha_pago: row.fecha_pago ?? null,
    estado,
    monto_pagado: num(row.monto_pagado),
  };
}

export function saleOut(row: Record<string, unknown>, cliente: Record<string, unknown> | null, cuotas: unknown[]) {
  return {
    id: Number(row.id),
    cliente_id: Number(row.cliente_id),
    vendedor_id: row.vendedor_id ? Number(row.vendedor_id) : null,
    cuenta_compra_id: row.cuenta_compra_id ? Number(row.cuenta_compra_id) : null,
    producto: row.producto,
    fecha_venta: row.fecha_venta ?? null,
    fecha_cotizacion: row.fecha_cotizacion ?? null,
    fecha_entrega: row.fecha_entrega ?? null,
    valor: num(row.valor),
    porcentaje: num(row.porcentaje),
    inicial: num(row.inicial),
    ganancia: num(row.ganancia),
    porcentaje_comision: row.porcentaje_comision != null ? num(row.porcentaje_comision) : DEFAULT_PORCENTAJE_COMISION,
    total: num(row.total),
    num_cuotas: Number(row.num_cuotas) || 1,
    cuota: num(row.cuota),
    periodo_pago: row.periodo_pago ?? "Mensual",
    fecha_cuota: row.fecha_cuota ?? null,
    valor_abonado: num(row.valor_abonado),
    pendiente: num(row.pendiente),
    compra: row.compra ?? null,
    tarjeta: row.tarjeta ?? null,
    cuota_tarjeta: row.cuota_tarjeta ?? null,
    cuotas_pagadas: row.cuotas_pagadas != null ? Number(row.cuotas_pagadas) : null,
    comision_monto: row.comision_monto != null ? num(row.comision_monto) : null,
    observaciones: row.observaciones ?? null,
    estado_registro: row.estado_registro ?? "venta",
    fecha_ultimo_pago: null as string | null,
    cuotas,
    cliente: cliente ? clientOut(cliente) : null,
    vendedor: null as { id: number; nombre_visible: string } | null,
  };
}

function clientFromJoin(row: Record<string, unknown>) {
  const c = row.clientes as Record<string, unknown> | null;
  if (!c || typeof c !== "object") return null;
  return {
    id: Number(c.id),
    nombre: c.nombre,
    telefono: c.telefono ?? null,
    identificacion: c.identificacion ?? null,
    email: c.email ?? null,
    direccion: c.direccion ?? null,
    texto_cliente: c.texto_cliente ?? null,
    notas: c.notas ?? null,
  };
}

function vendedorFromJoin(row: Record<string, unknown>) {
  const u = row.usuarios as Record<string, unknown> | null;
  if (!u || typeof u !== "object") return null;
  return {
    id: Number(u.id),
    nombre_visible: String(u.nombre_visible ?? ""),
  };
}

export async function listSales(db: SupabaseClient, me: ReturnType<typeof userOut>, estado: string | null) {
  let q = db
    .from("ventas")
    .select(
      "*, clientes(id, nombre, telefono, identificacion, email, direccion, texto_cliente, notas), usuarios(id, nombre_visible)",
    )
    .order("id", { ascending: false })
    .limit(200);
  if (estado) q = q.eq("estado_registro", estado);
  if (me.rol === "seller") q = q.eq("vendedor_id", me.id);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const ids = rows.map((r) => r.id);
  let lastBySale: Record<number, string> = {};
  const cuotasBySale: Record<number, ReturnType<typeof installmentOut>[]> = {};
  if (ids.length) {
    const [{ data: pagos }, { data: cuotasRows }] = await Promise.all([
      db.from("pagos").select("venta_id, fecha_pago").in("venta_id", ids),
      db.from("cuotas").select("*").in("venta_id", ids).order("numero_cuota"),
    ]);
    lastBySale = lastPaymentDatesBySale(pagos ?? []);
    for (const row of cuotasRows ?? []) {
      const vid = Number(row.venta_id);
      if (!cuotasBySale[vid]) cuotasBySale[vid] = [];
      cuotasBySale[vid].push(installmentOut(row));
    }
  }
  return rows.map((r) => {
    const cliente = clientFromJoin(r);
    const vendedor = vendedorFromJoin(r);
    const { clientes: _c, usuarios: _u, ...venta } = r as Record<string, unknown> & {
      clientes?: unknown;
      usuarios?: unknown;
    };
    const cuotas = cuotasBySale[Number(r.id)] ?? [];
    const sale = saleOut(venta, cliente, cuotas);
    sale.vendedor = vendedor;
    sale.fecha_ultimo_pago = lastBySale[sale.id] ?? null;
    Object.assign(sale, nextUnpaidDue(cuotas));
    return sale;
  });
}

export async function getSale(db: SupabaseClient, me: ReturnType<typeof userOut>, saleId: number) {
  const { data: row, error } = await db.from("ventas").select("*").eq("id", saleId).maybeSingle();
  if (error || !row) throw new Error("Venta no encontrada");
  if (me.rol === "seller" && Number(row.vendedor_id) !== me.id) throw new Error("Acceso denegado");

  const { data: cliente } = await db.from("clientes").select("*").eq("id", row.cliente_id).maybeSingle();
  const { data: vendedorRow } = row.vendedor_id
    ? await db.from("usuarios").select("id, nombre_visible").eq("id", row.vendedor_id).maybeSingle()
    : { data: null };
  const [{ data: cuotasRows }, { data: pagosRows }] = await Promise.all([
    db.from("cuotas").select("*").eq("venta_id", saleId).order("numero_cuota"),
    db.from("pagos").select("*").eq("venta_id", saleId).order("fecha_pago").order("id"),
  ]);
  const cuotas = (cuotasRows ?? []).map(installmentOut);
  const { data: cuentas } = await db.from("cuentas").select("*").order("nombre");
  const sale = saleOut(row, cliente, cuotas);
  sale.vendedor = vendedorRow
    ? { id: Number(vendedorRow.id), nombre_visible: String(vendedorRow.nombre_visible ?? "") }
    : null;
  sale.pagos = (pagosRows ?? []).map(paymentOut);
  if (sale.cuotas_pagadas == null) {
    sale.cuotas_pagadas = cuotas.filter((c) => c.estado === "pagada").length;
  }
  sale.fecha_ultimo_pago = await lastPaymentDateForSale(db, saleId);
  Object.assign(sale, nextUnpaidDue(cuotas));
  return { ...sale, cuentas: (cuentas ?? []).map((a) => ({ id: Number(a.id), nombre: a.nombre, tipo_cuenta: a.tipo_cuenta, saldo_inicial: num(a.saldo_inicial), notas: a.notas ?? null })) };
}

function ventaPayload(body: Record<string, unknown>, me: ReturnType<typeof userOut>, pricing: ReturnType<typeof computeSalePricing>, isQuote: boolean) {
  const today = new Date().toISOString().slice(0, 10);
  return {
    cliente_id: body.cliente_id,
    vendedor_id: body.vendedor_id ?? me.id,
    cuenta_compra_id: body.cuenta_compra_id || null,
    producto: body.producto,
    fecha_venta: isQuote ? null : (body.fecha_venta ?? today),
    fecha_cotizacion: isQuote ? (body.fecha_cotizacion ?? today) : body.fecha_cotizacion ?? null,
    fecha_entrega: body.fecha_entrega ?? null,
    valor: body.valor,
    porcentaje: body.porcentaje,
    inicial: body.inicial ?? 0,
    ganancia: pricing.ganancia,
    porcentaje_comision: body.porcentaje_comision != null
      ? num(body.porcentaje_comision)
      : DEFAULT_PORCENTAJE_COMISION,
    total: pricing.total,
    num_cuotas: effectiveNumCuotas(body.periodo_pago ?? "Mensual", body.num_cuotas ?? 1),
    cuota: pricing.cuota,
    periodo_pago: body.periodo_pago ?? "Mensual",
    fecha_cuota: body.fecha_cuota ?? null,
    valor_abonado: 0,
    pendiente: pricing.total,
    compra: body.compra ?? null,
    tarjeta: body.tarjeta ?? null,
    cuota_tarjeta: body.cuota_tarjeta ?? null,
    cuotas_pagadas: 0,
    comision_monto: body.comision_monto != null && body.comision_monto !== ""
      ? num(body.comision_monto)
      : null,
    observaciones: body.observaciones ?? null,
    estado_registro: isQuote ? "cotizacion" : "venta",
  };
}

async function rebuildCuotas(db: SupabaseClient, sale: Record<string, unknown>) {
  await db.from("cuotas").delete().eq("venta_id", sale.id);
  const built = rebuildInstallmentRows(sale);
  const rows = built.map((row) => ({ venta_id: sale.id, ...row }));
  if (rows.length) await db.from("cuotas").insert(rows);
}

export async function createSale(db: SupabaseClient, me: ReturnType<typeof userOut>, body: Record<string, unknown>) {
  const pricing = computeSalePricing(body);
  const isQuote = body.estado_registro === "cotizacion";
  if (me.rol === "seller") body.vendedor_id = me.id;
  const payload = ventaPayload(body, me, pricing, isQuote);
  const { data: row, error } = await db.from("ventas").insert(payload).select("*").single();
  if (error) throw new Error(error.message);
  if (!isQuote) await rebuildCuotas(db, row);
  return getSale(db, me, Number(row.id));
}

const VENTA_KEYS = new Set([
  "cliente_id", "vendedor_id", "cuenta_compra_id", "producto", "fecha_venta", "fecha_cotizacion",
  "fecha_entrega", "valor", "porcentaje", "inicial", "num_cuotas", "periodo_pago", "fecha_cuota",
  "compra", "tarjeta", "cuota_tarjeta", "porcentaje_comision", "comision_monto",
  "observaciones", "estado_registro", "cuota",
]);

export async function patchSale(db: SupabaseClient, me: ReturnType<typeof userOut>, saleId: number, body: Record<string, unknown>) {
  const { data: row, error: fe } = await db.from("ventas").select("*").eq("id", saleId).maybeSingle();
  if (fe || !row) throw new Error("Venta no encontrada");
  if (me.rol === "seller" && Number(row.vendedor_id) !== me.id) throw new Error("Acceso denegado");
  if (me.rol !== "admin") delete body.vendedor_id;

  const pricing = computeSalePricing(ventaPricingInput(row, body));
  const collected = num(row.valor_abonado);
  const patch: Record<string, unknown> = {
    ganancia: pricing.ganancia,
    total: pricing.total,
    cuota: pricing.cuota,
  };
  Object.keys(body).forEach((k) => {
    if (body[k] !== undefined && VENTA_KEYS.has(k)) patch[k] = body[k];
  });
  const periodoPago = String(patch.periodo_pago ?? row.periodo_pago ?? "Mensual");
  patch.num_cuotas = effectiveNumCuotas(periodoPago, patch.num_cuotas ?? row.num_cuotas);
  if (row.estado_registro === "cotizacion") {
    patch.pendiente = pricing.total;
  } else {
    patch.pendiente = Math.max(pricing.total - collected, 0);
  }
  const { error } = await db.from("ventas").update(patch).eq("id", saleId);
  if (error) throw new Error(error.message);
  if (row.estado_registro === "venta") {
    const { data: updated } = await db.from("ventas").select("*").eq("id", saleId).single();
    if (updated) {
      await rebuildCuotas(db, updated);
      await syncSalePaymentsToCuotas(db, saleId, num(updated.total));
    }
  }
  return getSale(db, me, saleId);
}

type DashboardMoraCliente = {
  cliente_id: number;
  cliente_nombre: string;
  monto_mora: number;
  cuotas_vencidas: number;
  dias_mora_max: number;
  num_ventas: number;
};

function buildDashboardCobros(
  list: Record<string, unknown>[],
  allCuotas: Record<string, unknown>[],
  clientById: Record<number, Record<string, unknown>>,
  todayStr: string,
  untilStr: string,
) {
  const saleIds = new Set(list.map((s) => Number(s.id)));
  const moraByCliente: Record<number, DashboardMoraCliente> = {};
  const proximos_cobros: Record<string, unknown>[] = [];

  list.forEach((s) => {
    (allCuotas ?? [])
      .filter((c) => saleIds.has(Number(c.venta_id)) && Number(c.venta_id) === Number(s.id))
      .forEach((row) => {
        const inst = installmentOut(row);
        if (inst.estado === "pagada") return;
        const dueRaw = inst.fecha_vencimiento ? String(inst.fecha_vencimiento).slice(0, 10) : "";
        if (!dueRaw) return;
        const client = clientById[Number(s.cliente_id)];
        const saldoCuota = Math.max(num(inst.monto) - num(inst.monto_pagado), 0);
        if (saldoCuota <= 0) return;

        const item = {
          venta_id: s.id,
          cliente_nombre: String(client?.nombre ?? ""),
          producto: s.producto,
          numero_cuota: inst.numero_cuota,
          monto: saldoCuota,
          fecha_vencimiento: dueRaw,
        };

        if (dueRaw < todayStr) {
          const cid = Number(s.cliente_id);
          if (!moraByCliente[cid]) {
            moraByCliente[cid] = {
              cliente_id: cid,
              cliente_nombre: item.cliente_nombre,
              monto_mora: 0,
              cuotas_vencidas: 0,
              dias_mora_max: 0,
              num_ventas: 0,
            };
          }
          const agg = moraByCliente[cid];
          agg.monto_mora += saldoCuota;
          agg.cuotas_vencidas += 1;
          const days = Math.floor(
            (Date.parse(`${todayStr}T12:00:00Z`) - Date.parse(`${dueRaw}T12:00:00Z`)) / 86_400_000,
          );
          if (days > agg.dias_mora_max) agg.dias_mora_max = days;
        } else if (dueRaw <= untilStr) {
          proximos_cobros.push(item);
        }
      });
  });

  const ventaCountByCliente: Record<number, Set<number>> = {};
  list.forEach((s) => {
    const cid = Number(s.cliente_id);
    if (!ventaCountByCliente[cid]) ventaCountByCliente[cid] = new Set();
    ventaCountByCliente[cid].add(Number(s.id));
  });
  const clientes_en_mora = Object.values(moraByCliente)
    .map((m) => ({
      ...m,
      monto_mora: Math.round(m.monto_mora * 100) / 100,
      num_ventas: ventaCountByCliente[m.cliente_id]?.size ?? 0,
    }))
    .sort((a, b) => b.monto_mora - a.monto_mora);

  proximos_cobros.sort((a, b) => String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)));

  return { clientes_en_mora, proximos_cobros };
}

function last12MonthKeys(): string[] {
  const months: string[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push(m);
  }
  return months;
}

function buildTendenciaMensual(
  list: Record<string, unknown>[],
  pagos: Record<string, unknown>[],
) {
  const months = last12MonthKeys();
  const vendido: Record<string, number> = {};
  const recaudado: Record<string, number> = {};
  months.forEach((m) => {
    vendido[m] = 0;
    recaudado[m] = 0;
  });

  list.forEach((s) => {
    const raw = s.fecha_venta ? String(s.fecha_venta).slice(0, 7) : "";
    if (raw && vendido[raw] != null) vendido[raw] += num(s.total);
  });

  pagos.forEach((p) => {
    const raw = p.fecha_pago ? String(p.fecha_pago).slice(0, 7) : "";
    if (raw && recaudado[raw] != null) recaudado[raw] += num(p.monto);
  });

  return months.map((mes) => ({
    mes,
    vendido: Math.round(vendido[mes]),
    recaudado: Math.round(recaudado[mes]),
  }));
}

function buildCobrosAgenda(
  proximos_cobros: Record<string, unknown>[],
  todayStr: string,
) {
  const byDate: Record<string, { monto: number; vencido: boolean }> = {};
  proximos_cobros.forEach((row) => {
    const fecha = String(row.fecha_vencimiento ?? "").slice(0, 10);
    if (!fecha) return;
    if (!byDate[fecha]) byDate[fecha] = { monto: 0, vencido: fecha < todayStr };
    byDate[fecha].monto += num(row.monto);
  });
  return Object.entries(byDate)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([fecha, v]) => ({ fecha, monto: Math.round(v.monto * 100) / 100, vencido: v.vencido }));
}

function buildVentasPorAsesor(
  list: Record<string, unknown>[],
  nombres: Record<number, string>,
) {
  const bySeller: Record<number, { vendedor_id: number; nombre: string; num_ventas: number; total_vendido: number }> =
    {};
  list.forEach((s) => {
    const vid = s.vendedor_id != null ? Number(s.vendedor_id) : 0;
    if (!bySeller[vid]) {
      bySeller[vid] = {
        vendedor_id: vid,
        nombre: nombres[vid] ?? (vid ? `Asesor #${vid}` : "Sin asesor"),
        num_ventas: 0,
        total_vendido: 0,
      };
    }
    bySeller[vid].num_ventas += 1;
    bySeller[vid].total_vendido += num(s.total);
  });
  return Object.values(bySeller).sort((a, b) => b.total_vendido - a.total_vendido);
}

export async function sellerDashboard(
  db: SupabaseClient,
  me: ReturnType<typeof userOut>,
  vendedorId: number | null = null,
) {
  const vistaGlobal = me.rol === "admin" && vendedorId == null;
  let targetId = me.id;
  if (me.rol === "seller") {
    if (vendedorId != null && vendedorId !== me.id) throw new Error("Acceso denegado");
    targetId = me.id;
  } else if (vendedorId != null) {
    targetId = vendedorId;
  }

  let listQuery = db.from("ventas").select("*").eq("estado_registro", "venta");
  if (!vistaGlobal) listQuery = listQuery.eq("vendedor_id", targetId);
  const { data: sales } = await listQuery;
  const list = sales ?? [];

  let total_vendido = 0;
  let total_recuperado = 0;
  let total_pendiente = 0;
  list.forEach((s) => {
    total_vendido += num(s.total);
    total_recuperado += num(s.valor_abonado);
    total_pendiente += num(s.pendiente);
  });

  const saleIds = list.map((s) => Number(s.id));
  let allCuotas: Record<string, unknown>[] = [];
  let pagosVentas: Record<string, unknown>[] = [];
  if (saleIds.length) {
    const [{ data: cuotasRows }, { data: pagosRows }] = await Promise.all([
      db.from("cuotas").select("*").in("venta_id", saleIds),
      db.from("pagos").select("venta_id, monto, fecha_pago").in("venta_id", saleIds),
    ]);
    allCuotas = cuotasRows ?? [];
    pagosVentas = pagosRows ?? [];
  }
  const { data: allClientes } = await db.from("clientes").select("*");
  const { data: usuarios } = await db.from("usuarios").select("id, nombre_visible");
  const clientById: Record<number, Record<string, unknown>> = {};
  (allClientes ?? []).forEach((c) => { clientById[Number(c.id)] = c; });
  const nombresAsesor: Record<number, string> = {};
  (usuarios ?? []).forEach((u) => { nombresAsesor[Number(u.id)] = String(u.nombre_visible ?? ""); });

  const todayStr = new Date().toISOString().slice(0, 10);
  const until = new Date();
  until.setDate(until.getDate() + 30);
  const untilStr = until.toISOString().slice(0, 10);
  const { clientes_en_mora, proximos_cobros } = buildDashboardCobros(
    list,
    allCuotas ?? [],
    clientById,
    todayStr,
    untilStr,
  );
  const proximas_cuotas = proximos_cobros.slice(0, 50);
  const ventas_por_asesor = vistaGlobal
    ? buildVentasPorAsesor(list, nombresAsesor)
    : [];
  const tendencia_mensual = buildTendenciaMensual(list, pagosVentas);
  const cobros_agenda = buildCobrosAgenda(proximos_cobros, todayStr);

  let nombre_vendedor = me.nombre_visible;
  let comisionPagada = 0;
  if (vistaGlobal) {
    nombre_vendedor = "Resumen general";
    comisionPagada = 0;
  } else {
    const { data: vendedorRow } = await db.from("usuarios").select("*").eq("id", targetId).maybeSingle();
    nombre_vendedor = String(vendedorRow?.nombre_visible ?? me.nombre_visible);
    comisionPagada = await readComisionPagadaUsuario(db, targetId);
  }
  const comision = computeCommissionSummary(list, comisionPagada);

  return {
    vista_global: vistaGlobal,
    solo_propias: me.rol === "seller",
    vendedor_id: vistaGlobal ? null : targetId,
    nombre_vendedor,
    valor_pagado: comisionPagada,
    total_vendido,
    total_recuperado,
    total_pendiente,
    num_ventas: list.length,
    ventas_por_asesor,
    tendencia_mensual,
    cobros_agenda,
    clientes_en_mora: clientes_en_mora.slice(0, 50),
    proximos_cobros: proximas_cuotas,
    proximas_cuotas,
    comision,
  };
}

const PAGO_KEYS = new Set(["monto", "fecha_pago", "cuenta_cobro_id", "notas"]);

export async function deleteSale(db: SupabaseClient, me: ReturnType<typeof userOut>, saleId: number) {
  if (me.rol !== "admin") throw new Error("Solo administrador");
  const { error } = await db.from("ventas").delete().eq("id", saleId);
  if (error) throw new Error(error.message);
  return { ok: true, id: saleId };
}

export async function patchPayment(
  db: SupabaseClient,
  me: ReturnType<typeof userOut>,
  saleId: number,
  paymentId: number,
  body: Record<string, unknown>,
) {
  const { data: ventaRow, error: ve } = await db.from("ventas").select("*").eq("id", saleId).maybeSingle();
  if (ve || !ventaRow) throw new Error("Venta no encontrada");
  if (me.rol === "seller" && Number(ventaRow.vendedor_id) !== me.id) throw new Error("Acceso denegado");
  if (ventaRow.estado_registro === "cotizacion") {
    throw new Error("Convierte la cotización en venta antes de editar cobros");
  }

  const { data: existing, error: pe } = await db
    .from("pagos")
    .select("*")
    .eq("id", paymentId)
    .eq("venta_id", saleId)
    .maybeSingle();
  if (pe || !existing) throw new Error("Cobro no encontrado");

  const patch: Record<string, unknown> = {};
  Object.keys(body).forEach((k) => {
    if (body[k] !== undefined && PAGO_KEYS.has(k)) patch[k] = body[k];
  });
  if (patch.cuenta_cobro_id === "") patch.cuenta_cobro_id = null;
  if (!Object.keys(patch).length) throw new Error("Sin cambios");

  const { error: ue } = await db.from("pagos").update(patch).eq("id", paymentId);
  if (ue) throw new Error(ue.message);

  const { data: refreshed } = await db.from("ventas").select("total").eq("id", saleId).single();
  await syncSalePaymentsToCuotas(db, saleId, num(refreshed?.total ?? ventaRow.total));

  return getSale(db, me, saleId);
}

export async function deletePayment(
  db: SupabaseClient,
  me: ReturnType<typeof userOut>,
  saleId: number,
  paymentId: number,
) {
  if (me.rol !== "admin") throw new Error("Solo administrador");
  const { data: ventaRow, error: ve } = await db.from("ventas").select("*").eq("id", saleId).maybeSingle();
  if (ve || !ventaRow) throw new Error("Venta no encontrada");
  if (me.rol === "seller" && Number(ventaRow.vendedor_id) !== me.id) throw new Error("Acceso denegado");
  if (ventaRow.estado_registro === "cotizacion") {
    throw new Error("Convierte la cotización en venta antes de eliminar cobros");
  }

  const { data: existing, error: pe } = await db
    .from("pagos")
    .select("id")
    .eq("id", paymentId)
    .eq("venta_id", saleId)
    .maybeSingle();
  if (pe || !existing) throw new Error("Cobro no encontrado");

  const { error: de } = await db.from("pagos").delete().eq("id", paymentId);
  if (de) throw new Error(de.message);

  const { data: refreshed } = await db.from("ventas").select("total").eq("id", saleId).single();
  await syncSalePaymentsToCuotas(db, saleId, num(refreshed?.total ?? ventaRow.total));

  return getSale(db, me, saleId);
}

export async function recordPayment(db: SupabaseClient, me: ReturnType<typeof userOut>, saleId: number, body: Record<string, unknown>) {
  const { data: ventaRow, error: ve } = await db.from("ventas").select("*").eq("id", saleId).maybeSingle();
  if (ve || !ventaRow) throw new Error("Venta no encontrada");
  if (me.rol === "seller" && Number(ventaRow.vendedor_id) !== me.id) throw new Error("Acceso denegado");
  if (ventaRow.estado_registro === "cotizacion") {
    throw new Error("Convierte la cotización en venta antes de registrar cobros");
  }

  const { data: inserted, error: pe } = await db.from("pagos").insert({
    venta_id: saleId,
    cuota_id: body.cuota_id ?? null,
    cuenta_cobro_id: body.cuenta_cobro_id ?? null,
    registrado_por_id: me.id,
    monto: body.monto,
    fecha_pago: body.fecha_pago ?? new Date().toISOString().slice(0, 10),
    notas: body.notas ?? null,
  }).select("id").single();
  if (pe) throw new Error(pe.message);

  const { count } = await db.from("cuotas").select("id", { count: "exact", head: true }).eq("venta_id", saleId);
  if (!count) await rebuildCuotas(db, ventaRow);

  await syncSalePaymentsToCuotas(db, saleId, num(ventaRow.total));

  return {
    id: inserted ? Number(inserted.id) : 0,
    monto: num(body.monto),
    fecha_pago: body.fecha_pago,
    cuenta_cobro_id: body.cuenta_cobro_id ?? null,
    cuota_id: body.cuota_id ?? null,
    notas: body.notas ?? null,
  };
}

export async function confirmSale(db: SupabaseClient, me: ReturnType<typeof userOut>, saleId: number, body: Record<string, unknown>) {
  const { data: row } = await db.from("ventas").select("*").eq("id", saleId).single();
  if (!row || row.estado_registro !== "cotizacion") throw new Error("Solo una cotización puede convertirse en venta");
  const today = new Date().toISOString().slice(0, 10);
  const patch = {
    estado_registro: "venta",
    fecha_venta: body.fecha_venta ?? today,
    fecha_entrega: body.fecha_entrega ?? row.fecha_entrega,
    inicial: body.inicial ?? row.inicial,
  };
  await db.from("ventas").update(patch).eq("id", saleId);
  const abono = num(body.valor_abonado);
  if (abono > 0) {
    await db.from("pagos").insert({
      venta_id: saleId,
      registrado_por_id: me.id,
      monto: abono,
      fecha_pago: patch.fecha_venta,
      notas: "Abono inicial al confirmar venta",
    });
  }
  const { data: updated } = await db.from("ventas").select("*").eq("id", saleId).single();
  if (updated) {
    await rebuildCuotas(db, updated);
    await syncSalePaymentsToCuotas(db, saleId, num(updated.total));
  }
  return getSale(db, me, saleId);
}
