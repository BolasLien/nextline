// 工作數據統計 API（NX-273）：共用核心，同時支援 Cloudflare D1 與 Node SQLite。
// 不新增資料表，直接從 issues、projects、comments、issue_events 計算。
import type { Database } from '../core/database';
import { HttpError, json } from './http';

const STATUSES = ['Backlog', 'Todo', 'In Progress', 'In Review', 'Done', 'Canceled'] as const;
type IssueStatus = (typeof STATUSES)[number];
export type StatsRange = '30' | '90' | 'all';

const DEFAULT_TZ_OFFSET = 480; // 台北時間 UTC+8
const MIN_TZ_OFFSET = -720;
const MAX_TZ_OFFSET = 840;
const HEATMAP_WEEKS = 52;
const DAY_MS = 86_400_000;

export interface StatsDoneItem {
  identifier: string;
  title: string;
  project_id: number | null;
  project_name: string | null;
  completed_at: string;
}

export interface StatsResponse {
  generated_at: string;
  tz_offset: number;
  range: StatsRange;
  owner: string;
  open_counts: Record<IssueStatus, number>;
  summary: {
    done_count: number;
    active_days: number;
    longest_streak: number;
    weekly_avg: number;
    human_actions: number;
    agent_actions: number;
    agent_ratio: number;
  };
  done_by_day: Record<string, StatsDoneItem[]>;
  activity_by_day: Record<string, number>;
  weekly_trend: {
    label: string;
    start_date: string;
    end_date: string;
    count: number;
  }[];
  by_project: {
    project_id: number | null;
    project_name: string;
    count: number;
  }[];
  actors: {
    name: string;
    is_human: boolean;
    count: number;
  }[];
  hours: {
    human: number[];
    agent: number[];
  };
}

interface StatusCountRow {
  status: string;
  count: number;
}

interface DoneIssueRow {
  number: number;
  title: string;
  project_id: number | null;
  project_name: string | null;
  completed_at: string;
}

interface TimeRow {
  created_at: string;
}

interface ActorRow {
  actor: string;
  created_at: string;
}

function parseRange(raw: string | null): StatsRange {
  if (raw === null || raw === '') return '30';
  if (raw === '30' || raw === '90' || raw === 'all') return raw;
  throw new HttpError(400, 'range 必須是 30、90 或 all');
}

function parseTzOffset(raw: string | null): number {
  if (raw === null || raw === '') return DEFAULT_TZ_OFFSET;
  if (!/^-?\d+$/.test(raw)) throw new HttpError(400, 'tz_offset 必須是整數（分鐘）');
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < MIN_TZ_OFFSET || n > MAX_TZ_OFFSET) {
    throw new HttpError(400, `tz_offset 必須介於 ${String(MIN_TZ_OFFSET)} 到 ${String(MAX_TZ_OFFSET)} 之間`);
  }
  return n;
}

function formatDateParts(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${String(y)}-${m}-${day}`;
}

function addUtcDays(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return formatDateParts(new Date(ms + days * DAY_MS));
}

function dayDiff(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / DAY_MS);
}

function toLocalParts(iso: string, tzOffset: number): { date: string; hour: number } | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const shifted = new Date(ms + tzOffset * 60_000);
  return { date: formatDateParts(shifted), hour: shifted.getUTCHours() };
}

function computeLongestStreak(dates: readonly string[]): number {
  if (dates.length === 0) return 0;
  const sorted = [...new Set(dates)].sort();
  let maxStreak = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev !== undefined && curr !== undefined && dayDiff(curr, prev) === 1) {
      cur++;
      if (cur > maxStreak) maxStreak = cur;
    } else {
      cur = 1;
    }
  }
  return maxStreak;
}

export async function computeStats(
  db: Database,
  options: { range: StatsRange; tzOffset: number; owner: string; nowMs?: number },
): Promise<StatsResponse> {
  const { range, tzOffset, owner } = options;
  const nowMs = options.nowMs ?? Date.now();
  const todayLocal = new Date(nowMs + tzOffset * 60_000);
  const todayStr = formatDateParts(todayLocal);
  const todayDow = todayLocal.getUTCDay(); // 0=Sun..6=Sat
  const endSat = addUtcDays(todayStr, 6 - todayDow);
  const heatmapStart = addUtcDays(endSat, -(HEATMAP_WEEKS * 7 - 1));

  const rangeCutoff = range === '30' ? addUtcDays(todayStr, -29) : range === '90' ? addUtcDays(todayStr, -89) : null;

  const [statusRes, doneRes, createdRes, commentRes, eventRes, doneWithoutEventRes] = await Promise.all([
    db
      .prepare('SELECT status, COUNT(*) AS count FROM issues WHERE archived_at IS NULL GROUP BY status')
      .all<StatusCountRow>(),
    db
      .prepare(
        `SELECT i.number, i.title, i.project_id, p.name AS project_name, i.completed_at
         FROM issues i
         LEFT JOIN projects p ON p.id = i.project_id
         WHERE i.archived_at IS NULL AND i.status = 'Done' AND i.completed_at IS NOT NULL
         ORDER BY i.completed_at DESC, i.number DESC`,
      )
      .all<DoneIssueRow>(),
    db
      .prepare('SELECT created_at FROM issues WHERE archived_at IS NULL')
      .all<TimeRow>(),
    db
      .prepare(
        `SELECT c.author AS actor, c.created_at
         FROM comments c
         JOIN issues i ON i.number = c.issue_number
         WHERE i.archived_at IS NULL`,
      )
      .all<ActorRow>(),
    db
      .prepare(
        `SELECT e.actor AS actor, e.created_at
         FROM issue_events e
         JOIN issues i ON i.number = e.issue_number
         WHERE i.archived_at IS NULL`,
      )
      .all<ActorRow>(),
    db
      .prepare(
        `SELECT i.completed_at AS created_at
         FROM issues i
         WHERE i.archived_at IS NULL
           AND i.status = 'Done'
           AND i.completed_at IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM issue_events e
             WHERE e.issue_number = i.number AND e.field = 'status' AND e.to_value = 'Done'
           )`,
      )
      .all<TimeRow>(),
  ]);

  const openCounts: Record<IssueStatus, number> = {
    Backlog: 0,
    Todo: 0,
    'In Progress': 0,
    'In Review': 0,
    Done: 0,
    Canceled: 0,
  };
  for (const row of statusRes.results) {
    if ((STATUSES as readonly string[]).includes(row.status)) {
      openCounts[row.status as IssueStatus] = row.count;
    }
  }

  const doneByDay: Record<string, StatsDoneItem[]> = {};
  const allDoneDates: string[] = [];
  const rangeDoneDates = new Set<string>();
  const doneByDayAll = new Map<string, number>();
  const projectCounts = new Map<string, { project_id: number | null; project_name: string; count: number }>();
  let rangeDoneCount = 0;

  for (const row of doneRes.results) {
    const local = toLocalParts(row.completed_at, tzOffset);
    if (local === null) continue;
    allDoneDates.push(local.date);
    doneByDayAll.set(local.date, (doneByDayAll.get(local.date) ?? 0) + 1);

    if (local.date >= heatmapStart && local.date <= todayStr) {
      const list = doneByDay[local.date] ?? [];
      list.push({
        identifier: `NX-${String(row.number)}`,
        title: row.title,
        project_id: row.project_id,
        project_name: row.project_name,
        completed_at: row.completed_at,
      });
      doneByDay[local.date] = list;
    }

    if (local.date <= todayStr && (rangeCutoff === null || local.date >= rangeCutoff)) {
      rangeDoneCount++;
      rangeDoneDates.add(local.date);
      const key = row.project_id === null ? 'none' : String(row.project_id);
      const existing = projectCounts.get(key);
      if (existing !== undefined) {
        existing.count++;
      } else {
        projectCounts.set(key, {
          project_id: row.project_id,
          project_name: row.project_name ?? '未分類',
          count: 1,
        });
      }
    }
  }

  // 全部動態（52 週棋盤格）：建票 + 留言 + 變更事件 + 沒有 Done 事件的舊完成票
  const activityByDay: Record<string, number> = {};
  const activityDates: string[] = [];
  const recordActivity = (iso: string) => {
    const local = toLocalParts(iso, tzOffset);
    if (local === null) return;
    if (local.date <= todayStr) activityDates.push(local.date);
    if (local.date >= heatmapStart && local.date <= todayStr) {
      activityByDay[local.date] = (activityByDay[local.date] ?? 0) + 1;
    }
  };

  for (const r of createdRes.results) recordActivity(r.created_at);
  for (const r of doneWithoutEventRes.results) recordActivity(r.created_at);

  const ownerNorm = owner.trim().toLowerCase();
  const actorCounts = new Map<string, number>();
  const hourHuman = Array.from({ length: 24 }, () => 0);
  const hourAgent = Array.from({ length: 24 }, () => 0);
  let humanActions = 0;
  let agentActions = 0;

  const recordActorActivity = (row: ActorRow) => {
    const local = toLocalParts(row.created_at, tzOffset);
    if (local === null) return;
    if (local.date <= todayStr) activityDates.push(local.date);
    if (local.date >= heatmapStart && local.date <= todayStr) {
      activityByDay[local.date] = (activityByDay[local.date] ?? 0) + 1;
    }
    if (local.date <= todayStr && (rangeCutoff === null || local.date >= rangeCutoff)) {
      const name = row.actor.trim() || '未知';
      actorCounts.set(name, (actorCounts.get(name) ?? 0) + 1);
      const isHuman = name.toLowerCase() === ownerNorm;
      if (isHuman) {
        humanActions++;
        hourHuman[local.hour] = (hourHuman[local.hour] ?? 0) + 1;
      } else {
        agentActions++;
        hourAgent[local.hour] = (hourAgent[local.hour] ?? 0) + 1;
      }
    }
  };

  for (const r of commentRes.results) recordActorActivity(r);
  for (const r of eventRes.results) recordActorActivity(r);

  // 每週完成趨勢（近 30 天顯示 5 週，近 90 天或全部顯示 8 週）
  const numWeeks = range === '30' ? 5 : 8;
  const weeklyTrend: StatsResponse['weekly_trend'] = [];
  for (let i = numWeeks - 1; i >= 0; i--) {
    const endDate = addUtcDays(todayStr, -i * 7);
    const startDate = addUtcDays(endDate, -6);
    let count = 0;
    for (const [day, n] of doneByDayAll) {
      if (day >= startDate && day <= endDate) count += n;
    }
    const [, mm, dd] = startDate.split('-');
    weeklyTrend.push({
      label: `${String(Number(mm))}/${String(Number(dd))}`,
      start_date: startDate,
      end_date: endDate,
      count,
    });
  }

  // 每週平均完成
  let daysSpan: number;
  if (range === '30') {
    daysSpan = 30;
  } else if (range === '90') {
    daysSpan = 90;
  } else {
    const earliestDate = activityDates.reduce<string | null>((min, d) => (min === null || d < min ? d : min), null);
    daysSpan = earliestDate === null ? 7 : Math.max(7, dayDiff(todayStr, earliestDate) + 1);
  }
  const weeklyAvg = Math.round((rangeDoneCount / (daysSpan / 7)) * 10) / 10;

  const totalActorActions = humanActions + agentActions;
  const agentRatio = totalActorActions === 0 ? 0 : Math.round((agentActions / totalActorActions) * 100);

  const byProject = [...projectCounts.values()].sort(
    (a, b) => b.count - a.count || a.project_name.localeCompare(b.project_name, 'zh-Hant'),
  );

  const actors = [...actorCounts.entries()]
    .map(([name, count]) => ({ name, is_human: name.toLowerCase() === ownerNorm, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hant'));

  return {
    generated_at: todayStr,
    tz_offset: tzOffset,
    range,
    owner,
    open_counts: openCounts,
    summary: {
      done_count: rangeDoneCount,
      active_days: rangeDoneDates.size,
      longest_streak: computeLongestStreak(allDoneDates),
      weekly_avg: weeklyAvg,
      human_actions: humanActions,
      agent_actions: agentActions,
      agent_ratio: agentRatio,
    },
    done_by_day: doneByDay,
    activity_by_day: activityByDay,
    weekly_trend: weeklyTrend,
    by_project: byProject,
    actors,
    hours: {
      human: hourHuman,
      agent: hourAgent,
    },
  };
}

export async function getStats(db: Database, url: URL, owner: string): Promise<Response> {
  const range = parseRange(url.searchParams.get('range'));
  const tzOffset = parseTzOffset(url.searchParams.get('tz_offset'));
  const data = await computeStats(db, { range, tzOffset, owner });
  return json(data);
}
