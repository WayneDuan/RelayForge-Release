import { useEffect, useState, type PointerEvent } from "react";
import type { ApiItem } from "@/types/app";
import { RESOURCE_GAP_MS, RESOURCE_WINDOW_MS, type NodeStats, type ResourceSample } from "@/utils/nodeTelemetry";

type StatusSlice = { label: string; count: number; color: string };

const colors = { active: "#16816a", inactive: "#a4afbf", quota: "#c18318" };
const scopes = [
  { id: "forwards", label: "转发" },
  { id: "tunnels", label: "隧道" },
  { id: "nodes", label: "节点" },
] as const;
const metrics = [
  { key: "cpu", label: "CPU", color: "#2563eb" },
  { key: "memory", label: "内存", color: "#16816a" },
] as const;
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const formatUsage = (value: number | null | undefined) => value == null ? "—" : `${value.toFixed(1)}%`;

export default function DashboardCharts({ isAdmin, nodes, tunnels, forwards, nodeStats }: {
  isAdmin: boolean;
  nodes: ApiItem[];
  tunnels: ApiItem[];
  forwards: ApiItem[];
  nodeStats: Record<string, NodeStats>;
}) {
  return (
    <div className="overview-charts">
      {isAdmin && <ResourceTrend nodes={nodes} nodeStats={nodeStats} />}
      <StatusBreakdown sources={{ nodes, tunnels, forwards }} isAdmin={isAdmin} />
    </div>
  );
}

function StatusBreakdown({ sources, isAdmin }: {
  sources: Record<typeof scopes[number]["id"], ApiItem[]>;
  isAdmin: boolean;
}) {
  const [scope, setScope] = useState<typeof scopes[number]["id"]>("forwards");
  const visibleScope = scope === "nodes" && !isAdmin ? "forwards" : scope;
  const items = sources[visibleScope];
  const active = items.filter((item) => Number(item.status) === 1).length;
  const overQuota = visibleScope === "forwards" ? items.filter((item) => Number(item.status) === 2).length : 0;
  const statusLabels = {
    forwards: ["运行中", "已暂停"],
    tunnels: ["已启用", "已停用"],
    nodes: ["在线", "离线"],
  };
  const [activeLabel, inactiveLabel] = statusLabels[visibleScope];
  const slices: StatusSlice[] = [
    { label: activeLabel, count: active, color: colors.active },
    { label: inactiveLabel, count: items.length - active - overQuota, color: colors.inactive },
  ];
  if (visibleScope === "forwards") slices.push({ label: "已超额", count: overQuota, color: colors.quota });

  let start = 0;
  const stops = slices.filter(({ count }) => count > 0).map(({ color, count }) => {
    const end = start + count / items.length;
    const stop = `${color} ${start}turn ${end}turn`;
    start = end;
    return stop;
  });

  return (
    <section className="overview-chart" aria-labelledby="overview-status-title">
      <header className="overview-chart-header">
        <h3 id="overview-status-title">状态分布</h3>
        <div className="segmented-control" role="group" aria-label="资源类型">
          {scopes.filter(({ id }) => isAdmin || id !== "nodes").map(({ id, label }) => (
            <button key={id} type="button" className={visibleScope === id ? "active" : ""} aria-pressed={visibleScope === id} onClick={() => setScope(id)}>{label}</button>
          ))}
        </div>
      </header>
      <div className="overview-status">
        <div className="overview-donut" style={{ background: stops.length ? `conic-gradient(${stops.join(", ")})` : undefined }}>
          <div className="overview-donut-center"><strong>{items.length}</strong><span>总数</span></div>
        </div>
        <ul className="overview-status-legend">
          {slices.map(({ label, count, color }) => (
            <li key={label}><i style={{ background: color }} /><span>{label}</span><strong>{count}</strong></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ResourceTrend({ nodes, nodeStats }: { nodes: ApiItem[]; nodeStats: Record<string, NodeStats> }) {
  const [nodeId, setNodeId] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const node = nodes.find((item) => String(item.id) === nodeId)
    ?? nodes.find((item) => Number(item.status) === 1)
    ?? nodes[0];
  const history = nodeStats[String(node?.id)]?.history ?? [];
  const end = Math.max(now, history[history.length - 1]?.at ?? 0);
  const start = end - RESOURCE_WINDOW_MS;
  const samples = history.filter(({ at }) => at >= start);

  return (
    <section className="overview-chart" aria-labelledby="overview-trend-title">
      <header className="overview-chart-header">
        <div><h3 id="overview-trend-title">节点负载趋势</h3><p>近 15 分钟 · 本次会话</p></div>
        {nodes.length > 0 && (
          <select className="overview-node-select" aria-label="查看节点负载" value={String(node?.id ?? "")} onChange={(event) => setNodeId(event.target.value)}>
            {nodes.map((item) => <option key={item.id} value={String(item.id)}>{item.name || `Node-${item.id}`}</option>)}
          </select>
        )}
      </header>
      <TrendPlot key={node?.id} start={start} samples={samples} emptyMessage={node ? "暂无近期上报数据" : "暂无接入节点"} />
    </section>
  );
}

const plotWidth = 1000;
const plotHeight = 160;
const xPosition = (at: number, start: number) => (at - start) / RESOURCE_WINDOW_MS;

function trendPath(samples: ResourceSample[], start: number, key: typeof metrics[number]["key"]) {
  let previousAt: number | null = null;
  return samples.map((sample) => {
    const value = sample[key];
    if (value === null) {
      previousAt = null;
      return "";
    }
    const startsSegment = previousAt === null || sample.at - previousAt > RESOURCE_GAP_MS;
    previousAt = sample.at;
    const point = `${xPosition(sample.at, start) * plotWidth},${(1 - value / 100) * plotHeight}`;
    return startsSegment ? `M${point}h0` : `L${point}`;
  }).join(" ");
}

function TrendPlot({ start, samples, emptyMessage }: { start: number; samples: ResourceSample[]; emptyMessage: string }) {
  const [activeAt, setActiveAt] = useState<number | null>(null);
  const selectedIndex = samples.findIndex(({ at }) => activeAt === at);
  const index = selectedIndex < 0 ? samples.length - 1 : selectedIndex;
  const selected = samples[index];

  const inspectPoint = (event: PointerEvent<HTMLDivElement>) => {
    if (!samples.length) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const time = start + (event.clientX - bounds.left) / bounds.width * RESOURCE_WINDOW_MS;
    const nearest = samples.reduce((closest, sample) => Math.abs(sample.at - time) < Math.abs(closest.at - time) ? sample : closest);
    setActiveAt(nearest.at);
  };

  return (
    <div className="overview-trend">
      <div className="overview-trend-legend">
        {metrics.map(({ key, label, color }) => <span key={key}><i style={{ background: color }} />{label}<strong>{formatUsage(selected?.[key])}</strong></span>)}
        {selected && <time dateTime={new Date(selected.at).toISOString()}>{clock.format(selected.at)}</time>}
      </div>
      <div className="overview-trend-scale" aria-hidden="true">
        <div className="overview-trend-y"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
        <div className="overview-trend-x"><span>15 分钟前</span><span>10 分钟前</span><span>5 分钟前</span><span>现在</span></div>
      </div>
      <div className="overview-trend-plot" onPointerDown={inspectPoint} onPointerMove={inspectPoint}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setActiveAt(null); }}
        role={selected ? "slider" : undefined} tabIndex={selected ? 0 : undefined} aria-label="查看负载采样"
        aria-valuemin={selected ? 1 : undefined} aria-valuemax={selected ? samples.length : undefined} aria-valuenow={selected ? index + 1 : undefined}
        aria-valuetext={selected ? `${clock.format(selected.at)}，CPU ${formatUsage(selected.cpu)}，内存 ${formatUsage(selected.memory)}` : undefined}
        onKeyDown={(event) => {
          const next = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowDown: index - 1, ArrowUp: index + 1, Home: 0, End: samples.length - 1 }[event.key];
          if (next === undefined || !selected) return;
          event.preventDefault();
          setActiveAt(samples[Math.max(0, Math.min(samples.length - 1, next))].at);
        }}>
        <svg viewBox={`0 0 ${plotWidth} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
          {metrics.map(({ key, color }) => <path key={key} d={trendPath(samples, start, key)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {selected ? (
          <div className="overview-trend-crosshair" style={{ left: `${xPosition(selected.at, start) * 100}%` }} aria-hidden="true">
            {metrics.map(({ key, color }) => {
              const value = selected[key];
              return value === null ? null : <i key={key} style={{ background: color, top: `${100 - value}%` }} />;
            })}
          </div>
        ) : <span className="overview-trend-empty">{emptyMessage}</span>}
      </div>
    </div>
  );
}
