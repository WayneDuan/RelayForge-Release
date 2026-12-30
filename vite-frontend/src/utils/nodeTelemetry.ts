export const RESOURCE_WINDOW_MS = 15 * 60 * 1000;
const SAMPLE_INTERVAL_MS = 10 * 1000;
export const RESOURCE_GAP_MS = 2 * SAMPLE_INTERVAL_MS;

export type ResourceSample = {
  at: number;
  cpu: number | null;
  memory: number | null;
};

export type NodeStats = {
  cpu: number | null;
  memory: number | null;
  history: ResourceSample[];
};

export function readUsage(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const usage = Number(value);
  return Number.isFinite(usage) && usage >= 0 && usage <= 100 ? usage : null;
}

export function appendResourceSample(history: ResourceSample[], sample: ResourceSample): ResourceSample[] {
  const recent = history.filter(({ at }) => at >= sample.at - RESOURCE_WINDOW_MS);
  const latest = recent[recent.length - 1];
  if (latest && Math.floor(latest.at / SAMPLE_INTERVAL_MS) === Math.floor(sample.at / SAMPLE_INTERVAL_MS)) {
    recent.pop();
  }
  return [...recent, sample];
}
