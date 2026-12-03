import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart, GaugeChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  ToolboxComponent,
  TitleComponent,
  BrushComponent,
  AxisPointerComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { LabelLayout, UniversalTransition } from "echarts/features";
import { getAppliedTheme } from "./theme.js";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GaugeChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  ToolboxComponent,
  TitleComponent,
  BrushComponent,
  AxisPointerComponent,
  LabelLayout,
  UniversalTransition,
  CanvasRenderer,
]);

const CHART_GROUP = "kys-dash";
let connected = false;

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function chartPalette() {
  const dark = getAppliedTheme() === "dark";
  return {
    text: cssVar("--text", dark ? "#e8eef5" : "#15202b"),
    muted: cssVar("--muted", dark ? "#8b9cb3" : "#5c6b7f"),
    border: cssVar("--border", dark ? "#2a3545" : "#d5dde8"),
    ok: cssVar("--ok", dark ? "#3dd68c" : "#059669"),
    warn: cssVar("--warn", dark ? "#f5a524" : "#d97706"),
    danger: cssVar("--danger", dark ? "#f07178" : "#dc2626"),
    accent: cssVar("--accent", dark ? "#3d8bfd" : "#2563eb"),
    card: cssVar("--card", dark ? "#1a2332" : "#ffffff"),
  };
}

function copFormat(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function mesCorto(ym) {
  const [y, m] = String(ym).split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleDateString("es-CO", { month: "short", year: "2-digit" });
}

function toolbox(p) {
  return {
    right: 8,
    feature: {
      dataZoom: { yAxisIndex: "none" },
      dataView: { readOnly: true, title: "Datos", lang: ["Vista de datos", "Cerrar", "Actualizar"] },
      restore: { title: "Restaurar" },
      saveAsImage: { title: "Guardar", name: "kys-panel" },
    },
    iconStyle: { borderColor: p.muted },
  };
}

function baseOption() {
  const p = chartPalette();
  return {
    group: CHART_GROUP,
    textStyle: { color: p.text, fontFamily: "Segoe UI, system-ui, sans-serif" },
    color: [p.accent, p.ok, p.warn, p.danger, "#a78bfa", "#38bdf8"],
    axisPointer: { link: [{ xAxisIndex: "all" }] },
  };
}

function getOrCreateChart(el) {
  let inst = echarts.getInstanceByDom(el);
  if (!inst) {
    inst = echarts.init(el, null, { renderer: "canvas" });
  }
  return inst;
}

export function disposeChartsIn(root) {
  echarts.disconnect(CHART_GROUP);
  connected = false;
  root.querySelectorAll(".dash-echart").forEach((node) => {
    const inst = echarts.getInstanceByDom(node);
    if (inst) inst.dispose();
  });
}

export function resizeChartsIn(root) {
  root.querySelectorAll(".dash-echart").forEach((node) => {
    const inst = echarts.getInstanceByDom(node);
    if (inst) inst.resize();
  });
}

function linkCharts() {
  if (connected) return;
  echarts.connect(CHART_GROUP);
  connected = true;
}

/**
 * @param {HTMLElement} root
 * @param {object} payload — raw API data
 * @param {object} view — output of computeKpis (mora, prox, agenda, trend, recaudado, pendiente, pctRec)
 * @param {object} ctx — event callbacks
 */
export function mountDashboardCharts(root, payload, view, ctx = {}) {
  const p = chartPalette();
  const recaudado = view?.recaudado ?? payload.total_recuperado ?? 0;
  const pendiente = view?.pendiente ?? payload.total_pendiente ?? 0;
  const total = recaudado + pendiente;
  const pctRecaudo = total > 0 ? Math.round((recaudado / total) * 1000) / 10 : 0;
  const highlightMes = ctx.filters?.mes ?? "";
  const highlightCliente = ctx.filters?.cliente ?? "";

  const gaugeEl = root.querySelector('[data-chart="gauge"]');
  if (gaugeEl) {
    const inst = getOrCreateChart(gaugeEl);
    inst.setOption(
      {
        ...baseOption(),
        animationDuration: 600,
        animationEasing: "cubicOut",
        series: [
          {
            type: "gauge",
            startAngle: 200,
            endAngle: -20,
            min: 0,
            max: 100,
            radius: "92%",
            pointer: { show: true, length: "55%", width: 6 },
            progress: { show: true, width: 14, roundCap: true, itemStyle: { color: p.ok } },
            axisLine: { lineStyle: { width: 14, color: [[1, p.border]] } },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { color: p.muted, distance: 18, fontSize: 10 },
            detail: {
              valueAnimation: true,
              formatter: "{value}%",
              color: p.text,
              fontSize: 22,
              offsetCenter: [0, "28%"],
            },
            title: { show: true, offsetCenter: [0, "62%"], color: p.muted, fontSize: 12, text: "Recaudo" },
            data: [{ value: pctRecaudo }],
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.on("click", () => ctx.onKpiFocus?.("recaudo"));
  }

  const donutEl = root.querySelector('[data-chart="donut"]');
  if (donutEl) {
    const inst = getOrCreateChart(donutEl);
    inst.setOption(
      {
        ...baseOption(),
        tooltip: { trigger: "item", formatter: (i) => `${i.name}<br/>${copFormat(i.value)} (${i.percent}%)` },
        legend: { bottom: 0, textStyle: { color: p.muted } },
        toolbox: toolbox(p),
        series: [
          {
            type: "pie",
            selectedMode: "single",
            radius: ["48%", "72%"],
            avoidLabelOverlap: true,
            itemStyle: { borderRadius: 6, borderColor: p.card, borderWidth: 2 },
            emphasis: { scale: true, scaleSize: 8 },
            label: { color: p.text, formatter: "{b}\n{d}%" },
            data: [
              { name: "Recaudado", value: recaudado, itemStyle: { color: p.ok } },
              { name: "Pendiente", value: pendiente, itemStyle: { color: p.warn } },
            ],
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.on("click", (ev) => {
      if (ev.name === "Pendiente") ctx.onKpiFocus?.("pendiente");
      else ctx.onKpiFocus?.("recaudo");
    });
  }

  const trend = view?.trend?.length ? view.trend : payload.tendencia_mensual ?? [];
  const trendEl = root.querySelector('[data-chart="trend"]');
  if (trendEl) {
    const inst = getOrCreateChart(trendEl);
    const fullTrend = payload.tendencia_mensual ?? [];
    const labels = (fullTrend.length ? fullTrend : trend).map((t) => mesCorto(t.mes));
    const vendidoData = (fullTrend.length ? fullTrend : trend).map((t) => ({
      value: t.vendido,
      mes: t.mes,
      itemStyle: highlightMes && t.mes === highlightMes ? { color: p.warn, shadowBlur: 12, shadowColor: p.warn } : {},
    }));
    const recaudData = (fullTrend.length ? fullTrend : trend).map((t) => t.recaudado);
    inst.setOption(
      {
        ...baseOption(),
        tooltip: { trigger: "axis", valueFormatter: (v) => copFormat(v) },
        legend: { top: 0, textStyle: { color: p.muted } },
        toolbox: {
          ...toolbox(p),
          feature: {
            ...toolbox(p).feature,
            magicType: { type: ["line", "bar"], title: { line: "Línea", bar: "Barras" } },
          },
        },
        brush: { toolbox: ["lineX", "clear"], xAxisIndex: 0, brushStyle: { borderWidth: 1, color: `${p.accent}33`, borderColor: p.accent } },
        dataZoom: [{ type: "inside", start: 0, end: 100 }, { type: "slider", height: 18, bottom: 4 }],
        grid: { left: 48, right: 16, top: 48, bottom: 64 },
        xAxis: { type: "category", data: labels, axisLabel: { color: p.muted } },
        yAxis: {
          type: "value",
          axisLabel: {
            color: p.muted,
            formatter: (v) => (v >= 1e6 ? `${Math.round(v / 1e6)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v),
          },
          splitLine: { lineStyle: { color: p.border } },
        },
        series: [
          {
            name: "Vendido",
            type: "bar",
            barMaxWidth: 28,
            itemStyle: { borderRadius: [4, 4, 0, 0], color: p.accent },
            data: vendidoData,
          },
          {
            name: "Recaudado",
            type: "line",
            smooth: true,
            symbolSize: 8,
            lineStyle: { width: 3, color: p.ok },
            itemStyle: { color: p.ok },
            areaStyle: { color: `${p.ok}33` },
            data: recaudData,
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.off("brushEnd");
    inst.on("click", (ev) => {
      if (ev.componentType !== "series" || ev.dataIndex == null) return;
      const mes = fullTrend[ev.dataIndex]?.mes ?? trend[ev.dataIndex]?.mes;
      if (mes) ctx.onMesSelect?.(mes);
    });
    inst.on("brushEnd", (params) => {
      const area = params.areas?.[0];
      if (!area || area.coordRange == null) return;
      const [i0, i1] = area.coordRange;
      const from = fullTrend[Math.floor(i0)]?.mes;
      const to = fullTrend[Math.floor(i1)]?.mes;
      ctx.onMesRange?.(from, to);
    });
  }

  const asesores = payload.ventas_por_asesor ?? [];
  const asesorEl = root.querySelector('[data-chart="asesores"]');
  if (asesorEl && asesores.length) {
    const inst = getOrCreateChart(asesorEl);
    inst.setOption(
      {
        ...baseOption(),
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          formatter: (params) => {
            const a = asesores[params[0]?.dataIndex];
            if (!a) return "";
            return `${a.nombre}<br/>${copFormat(a.total_vendido)}<br/>${a.num_ventas} ventas<br/><span style="color:${p.muted}">Clic para filtrar asesor</span>`;
          },
        },
        toolbox: toolbox(p),
        grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
        xAxis: { type: "value", axisLabel: { color: p.muted, formatter: (v) => copFormat(v) }, splitLine: { lineStyle: { color: p.border } } },
        yAxis: { type: "category", data: asesores.map((a) => a.nombre), axisLabel: { color: p.text } },
        series: [
          {
            type: "bar",
            data: asesores.map((a) => a.total_vendido),
            itemStyle: { borderRadius: [0, 4, 4, 0], color: p.accent },
            emphasis: { focus: "series" },
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.on("click", (ev) => {
      const a = asesores[ev.dataIndex];
      if (a?.vendedor_id) ctx.onAsesorDrill?.(a.vendedor_id);
    });
  }

  const mora = (view?.mora ?? payload.clientes_en_mora ?? []).slice(0, 12);
  const moraEl = root.querySelector('[data-chart="mora"]');
  if (moraEl) {
    const inst = getOrCreateChart(moraEl);
    inst.setOption(
      {
        ...baseOption(),
        tooltip: {
          trigger: "axis",
          formatter: (params) => {
            const c = mora[params[0]?.dataIndex];
            if (!c) return "";
            return `${c.cliente_nombre}<br/>${copFormat(c.monto_mora)}<br/>Clic para filtrar tabla`;
          },
        },
        toolbox: toolbox(p),
        grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
        xAxis: { type: "value", axisLabel: { color: p.muted, formatter: (v) => copFormat(v) }, splitLine: { lineStyle: { color: p.border } } },
        yAxis: {
          type: "category",
          data: mora.length ? mora.map((c) => c.cliente_nombre) : ["—"],
          axisLabel: { color: p.text, width: 100, overflow: "truncate" },
        },
        series: [
          {
            type: "bar",
            data: mora.map((c) => ({
              value: c.monto_mora,
              itemStyle:
                highlightCliente && c.cliente_nombre === highlightCliente
                  ? { color: p.danger, shadowBlur: 14, shadowColor: p.danger }
                  : { color: p.danger, borderRadius: [0, 4, 4, 0] },
            })),
            emphasis: { focus: "self" },
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.on("click", (ev) => {
      const c = mora[ev.dataIndex];
      if (c) ctx.onClienteSelect?.(c.cliente_nombre);
    });
  }

  const agendaFull = payload.cobros_agenda ?? [];
  const agenda = view?.agenda?.length ? view.agenda : agendaFull;
  const cobrosEl = root.querySelector('[data-chart="cobros"]');
  if (cobrosEl) {
    const inst = getOrCreateChart(cobrosEl);
    const source = agendaFull.length ? agendaFull : agenda;
    const highlightFecha = ctx.filters?.fecha ?? "";
    inst.setOption(
      {
        ...baseOption(),
        tooltip: {
          trigger: "axis",
          formatter: (params) => {
            const item = source[params[0]?.dataIndex];
            if (!item) return copFormat(params[0]?.value);
            return `${item.fecha}<br/>${copFormat(item.monto)}<br/>Clic o selecciona con pincel`;
          },
        },
        toolbox: {
          ...toolbox(p),
          feature: {
            ...toolbox(p).feature,
            brush: { type: ["lineX", "clear"], title: { lineX: "Selección", clear: "Limpiar" } },
          },
        },
        brush: { toolbox: ["lineX", "clear"], xAxisIndex: 0, brushStyle: { borderWidth: 1, color: `${p.warn}33`, borderColor: p.warn } },
        dataZoom: [{ type: "inside" }, { type: "slider", height: 18, bottom: 4 }],
        grid: { left: 48, right: 16, top: 32, bottom: 56 },
        xAxis: { type: "category", data: source.map((a) => a.fecha.slice(5)), axisLabel: { color: p.muted, rotate: 35 } },
        yAxis: { type: "value", axisLabel: { color: p.muted, formatter: (v) => copFormat(v) }, splitLine: { lineStyle: { color: p.border } } },
        series: [
          {
            type: "bar",
            data: source.map((a) => ({
              value: a.monto,
              fecha: a.fecha,
              itemStyle: {
                borderRadius: [4, 4, 0, 0],
                color: highlightFecha && a.fecha === highlightFecha ? p.accent : a.vencido ? p.danger : p.warn,
              },
            })),
            emphasis: { focus: "series" },
          },
        ],
      },
      { notMerge: true },
    );
    inst.off("click");
    inst.off("brushEnd");
    inst.on("click", (ev) => {
      const item = source[ev.dataIndex];
      if (item?.fecha) ctx.onFechaSelect?.(item.fecha);
    });
    inst.on("brushEnd", (params) => {
      const area = params.areas?.[0];
      if (!area || area.coordRange == null) return;
      const [i0, i1] = area.coordRange;
      const from = source[Math.floor(i0)]?.fecha;
      const to = source[Math.floor(i1)]?.fecha;
      if (from || to) ctx.onDateRange?.(from, to);
    });
  }

  linkCharts();
}