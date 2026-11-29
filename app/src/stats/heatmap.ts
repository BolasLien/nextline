// 棋盤格與數據頁純函式（NX-273）：52 週日期格計算、色階與時區標籤。
import type { StatsDoneItem } from '../api/types';

export type HeatmapMode = 'done' | 'activity';

export interface HeatmapCell {
  date: string;
  val: number;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
}

export interface HeatmapMonthLabel {
  label: string;
  leftPx: number;
}

export interface HeatmapGrid {
  weeks: number;
  widthPx: number;
  months: HeatmapMonthLabel[];
  cells: HeatmapCell[];
  totalCount: number;
}

const DAY_MS = 86_400_000;
const CELL_STEP_PX = 16; // 13px cell + 3px gap

function formatDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${String(y)}-${m}-${day}`;
}

function addDays(dateStr: string, days: number): Date {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * DAY_MS);
}

export function levelOf(val: number, mode: HeatmapMode): 0 | 1 | 2 | 3 | 4 {
  if (val <= 0) return 0;
  if (mode === 'done') {
    if (val >= 9) return 4;
    if (val >= 6) return 3;
    if (val >= 3) return 2;
    return 1;
  }
  if (val >= 25) return 4;
  if (val >= 12) return 3;
  if (val >= 5) return 2;
  return 1;
}

export function buildHeatmap(
  todayStr: string,
  doneByDay: Readonly<Record<string, readonly StatsDoneItem[]>>,
  activityByDay: Readonly<Record<string, number>>,
  mode: HeatmapMode,
  weeks = 52,
): HeatmapGrid {
  const today = new Date(Date.parse(`${todayStr}T00:00:00Z`));
  const endDow = today.getUTCDay(); // 0=Sun..6=Sat
  const endSat = addDays(todayStr, 6 - endDow);
  const startSunMs = endSat.getTime() - (weeks * 7 - 1) * DAY_MS;

  const months: HeatmapMonthLabel[] = [];
  const cells: HeatmapCell[] = [];
  let totalCount = 0;
  let lastMonth = -1;
  let lastLabelW = -4;

  for (let w = 0; w < weeks; w++) {
    const weekStart = new Date(startSunMs + w * 7 * DAY_MS);
    const month = weekStart.getUTCMonth();
    if (month !== lastMonth) {
      if (w - lastLabelW >= 3) {
        months.push({ label: `${String(month + 1)}月`, leftPx: w * CELL_STEP_PX });
        lastLabelW = w;
      }
      lastMonth = month;
    }
    for (let d = 0; d < 7; d++) {
      const cur = new Date(startSunMs + (w * 7 + d) * DAY_MS);
      const ds = formatDate(cur);
      const isFuture = ds > todayStr;
      const doneLen = doneByDay[ds]?.length ?? 0;
      const actCount = activityByDay[ds] ?? 0;
      const val = mode === 'done' ? doneLen : actCount;
      if (!isFuture) totalCount += val;
      cells.push({
        date: ds,
        val,
        level: isFuture ? 0 : levelOf(val, mode),
        isFuture,
      });
    }
  }

  return {
    weeks,
    widthPx: weeks * CELL_STEP_PX - 3,
    months,
    cells,
    totalCount,
  };
}

export function defaultSelectedDay(
  todayStr: string,
  doneByDay: Readonly<Record<string, readonly StatsDoneItem[]>>,
): string {
  const days = Object.entries(doneByDay)
    .filter(([d, list]) => d <= todayStr && list.length > 0)
    .map(([d]) => d)
    .sort();
  return days.at(-1) ?? todayStr;
}

export function formatTzLabel(tzOffsetMinutes: number): string {
  if (tzOffsetMinutes === 480) return '台北時間（UTC+8）';
  const sign = tzOffsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(tzOffsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `UTC${sign}${String(hours)}` : `UTC${sign}${String(hours)}:${String(mins).padStart(2, '0')}`;
}
