// 「數據」頁（NX-273）：4 個 KPI、GitHub 風格 52 週棋盤格、每週完成趨勢、各 Project 完成量、人機協作分工、24 小時活動分布。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useApiContext } from '../api/ApiProvider';
import type { StatsRange, StatsResponse } from '../api/types';
import { PageHeader } from '../shell/AppShell';
import { projectColorClass } from '../shell/sprints';
import { ErrorState, Skeleton } from '../ui/states';
import { MOBILE_QUERY, useMediaQuery } from '../ui/useMediaQuery';
import { buildHeatmap, defaultSelectedDay, formatTzLabel, type HeatmapMode } from './heatmap';
import './stats.css';

const RANGE_OPTIONS: { value: StatsRange; label: string; weeklySub: string; actorSub: string }[] = [
  { value: '30', label: '近 30 天', weeklySub: '近 4 週平均節奏', actorSub: '近 30 天留言與推進' },
  { value: '90', label: '近 90 天', weeklySub: '近 13 週平均節奏', actorSub: '近 90 天留言與推進' },
  { value: 'all', label: '全部', weeklySub: '全期間平均節奏', actorSub: '全期間留言與推進' },
];

function projectColorVar(projectId: number | null): string {
  return projectId === null ? 'var(--project-10)' : `var(--project-${String((projectId % 10) + 1)})`;
}

interface TooltipState {
  text: string;
  x: number;
  y: number;
}

export function StatsPage() {
  const { api } = useApiContext();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const isMobile = useMediaQuery(MOBILE_QUERY);

  const [range, setRange] = useState<StatsRange>('30');
  const [hmMode, setHmMode] = useState<HeatmapMode>('done');
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);
  const hmScrollRef = useRef<HTMLDivElement>(null);

  const tzOffset = useMemo(() => -new Date().getTimezoneOffset(), []);

  const load = useCallback(
    async (targetRange: StatsRange) => {
      setError(null);
      try {
        const res = await api.getStats({ range: targetRange, tz_offset: tzOffset });
        setData(res);
        setSelectedDay((prev) => prev ?? defaultSelectedDay(res.generated_at, res.done_by_day));
      } catch (e) {
        setError(e instanceof Error ? e.message : '無法載入數據');
      } finally {
        setLoading(false);
      }
    },
    [api, tzOffset],
  );

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const heatmap = useMemo(() => {
    if (data === null) return null;
    return buildHeatmap(data.generated_at, data.done_by_day, data.activity_by_day, hmMode);
  }, [data, hmMode]);

  // 棋盤格載入完成後自動捲到最右（最近一週）
  useEffect(() => {
    const el = hmScrollRef.current;
    if (el !== null) el.scrollLeft = el.scrollWidth;
  }, [heatmap?.weeks, data?.generated_at]);

  const showTip = useCallback((e: React.MouseEvent, text: string) => {
    setTip({
      text,
      x: Math.min(window.innerWidth - 220, e.clientX + 12),
      y: Math.max(10, e.clientY - 34),
    });
  }, []);

  const hideTip = useCallback(() => {
    setTip(null);
  }, []);

  const openIssue = useCallback(
    (identifier: string) => {
      if (isMobile) {
        void navigate(`/issues/${encodeURIComponent(identifier)}`);
        return;
      }
      setParams((p) => {
        const next = new URLSearchParams(p);
        next.set('peek', identifier);
        return next;
      });
    },
    [isMobile, navigate, setParams],
  );

  const rangeMeta = RANGE_OPTIONS.find((o) => o.value === range) ?? RANGE_OPTIONS[0];

  const activeDay = selectedDay ?? data?.generated_at ?? '';
  const dayItems = data?.done_by_day[activeDay] ?? [];
  const dayAct = data?.activity_by_day[activeDay] ?? 0;

  return (
    <>
      <PageHeader title="數據">
        <div className="stats-seg" role="group" aria-label="時間區間">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              data-range={opt.value}
              aria-pressed={range === opt.value}
              onClick={() => { setRange(opt.value); }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </PageHeader>
      <div className="view stats-page">
        <div className="stats-wrap">
          {loading && data === null && (
            <div className="stats-loading" aria-busy="true" aria-label="數據載入中">
              <div className="stats-loading-kpis">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="stats-kpi">
                    <Skeleton width="short" />
                    <Skeleton width="title" />
                  </div>
                ))}
              </div>
              <div className="stats-card">
                <Skeleton width="title" />
                <Skeleton width="full" />
              </div>
            </div>
          )}

          {error !== null && data === null && (
            <ErrorState title="無法載入數據" message={error} onRetry={() => { void load(range); }} />
          )}

          {data !== null && heatmap !== null && (
            <>
              {/* 4 個 KPI */}
              <section className="stats-kpi-grid" aria-label="核心摘要">
                <div className="stats-kpi">
                  <span className="stats-kpi-lbl">完成票數</span>
                  <span className="stats-kpi-val" data-kpi="done">{data.summary.done_count}</span>
                  <span className="stats-kpi-sub">
                    待驗收 <strong>{data.open_counts['In Review']}</strong> 張・進行中 {data.open_counts['In Progress']} 張
                  </span>
                </div>
                <div className="stats-kpi">
                  <span className="stats-kpi-lbl">活躍天數</span>
                  <span className="stats-kpi-val" data-kpi="days">{data.summary.active_days} 天</span>
                  <span className="stats-kpi-sub">最長連續完成 {data.summary.longest_streak} 天</span>
                </div>
                <div className="stats-kpi">
                  <span className="stats-kpi-lbl">平均每週完成</span>
                  <span className="stats-kpi-val" data-kpi="weekly">{data.summary.weekly_avg.toFixed(1)} 張</span>
                  <span className="stats-kpi-sub">{rangeMeta?.weeklySub}</span>
                </div>
                <div className="stats-kpi">
                  <span className="stats-kpi-lbl">人機協作比例</span>
                  <span className="stats-kpi-val" data-kpi="ratio">{data.summary.agent_ratio}% AI</span>
                  <span className="stats-kpi-sub">
                    {data.owner} {data.summary.human_actions + data.summary.agent_actions === 0 ? 0 : 100 - data.summary.agent_ratio}%・
                    <span className="agent-em">Agent {data.summary.agent_ratio}%</span>
                  </span>
                </div>
              </section>

              {/* GitHub 風格 52 週每日節奏棋盤格 */}
              <section className="stats-card" aria-label="每日節奏棋盤格">
                <div className="stats-card-hd">
                  <div>
                    <h2 className="stats-card-title">每日節奏</h2>
                    <span className="stats-card-meta" data-hm-summary>
                      {hmMode === 'done'
                        ? `過去一年共完成 ${String(heatmap.totalCount)} 張票`
                        : `過去一年共 ${String(heatmap.totalCount)} 次建票、留言與推進動態`}
                    </span>
                  </div>
                  <div className="stats-seg" role="group" aria-label="棋盤格指標">
                    <button
                      type="button"
                      data-hm-mode="done"
                      aria-pressed={hmMode === 'done'}
                      onClick={() => { setHmMode('done'); }}
                    >
                      完成票數
                    </button>
                    <button
                      type="button"
                      data-hm-mode="activity"
                      aria-pressed={hmMode === 'activity'}
                      onClick={() => { setHmMode('activity'); }}
                    >
                      全部動態
                    </button>
                  </div>
                </div>

                <div className="hm-scroll" ref={hmScrollRef}>
                  <div className="hm-inner">
                    <div className="hm-months">
                      <div />
                      <div className="hm-month-track" style={{ width: `${String(heatmap.widthPx)}px` }}>
                        {heatmap.months.map((m) => (
                          <span key={`${m.label}-${String(m.leftPx)}`} className="hm-month-lbl" style={{ left: `${String(m.leftPx)}px` }}>
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="hm-body">
                      <div className="hm-days" aria-hidden="true">
                        <span />
                        <span>一</span>
                        <span />
                        <span>三</span>
                        <span />
                        <span>五</span>
                        <span />
                      </div>
                      <div className={hmMode === 'activity' ? 'hm-grid mode-activity' : 'hm-grid'}>
                        {heatmap.cells.map((cell) => {
                          const selected = cell.date === activeDay;
                          const tipText = `${cell.date}・${hmMode === 'done' ? `完成 ${String(cell.val)} 張` : `${String(cell.val)} 次動態`}`;
                          return (
                            <button
                              key={cell.date}
                              type="button"
                              className={`hm-cell${cell.isFuture ? ' is-future' : ''}${selected ? ' is-selected' : ''}`}
                              data-lv={String(cell.level)}
                              data-day={cell.date}
                              data-val={String(cell.val)}
                              aria-label={tipText}
                              aria-pressed={selected}
                              disabled={cell.isFuture}
                              onMouseEnter={(e) => { showTip(e, tipText); }}
                              onMouseLeave={hideTip}
                              onClick={() => { setSelectedDay(cell.date); }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="hm-footer">
                  <span>點任一格子查看當天完成的票</span>
                  <div className="hm-legend" aria-hidden="true">
                    <span>少</span>
                    {[0, 1, 2, 3, 4].map((lv) => (
                      <span
                        key={lv}
                        className="hm-swatch"
                        style={{ background: `var(${hmMode === 'activity' ? '--hm-act-' : '--hm-'}${String(lv)})` }}
                      />
                    ))}
                    <span>多</span>
                  </div>
                </div>

                <div className="day-detail" data-day-detail>
                  <div className="day-detail-hd">
                    <span data-day-title>{activeDay}</span>
                    <span className="stats-card-meta">
                      完成 {dayItems.length} 張・總動態 {dayAct} 次
                    </span>
                  </div>
                  {dayItems.length === 0 ? (
                    <div className="day-empty">
                      這一天沒有完成紀錄{dayAct > 0 ? `（但有 ${String(dayAct)} 次建票、留言或推進動態）` : ''}
                    </div>
                  ) : (
                    <div className="day-list">
                      {dayItems.map((it) => (
                        <button
                          key={it.identifier}
                          type="button"
                          className="day-item"
                          onClick={() => { openIssue(it.identifier); }}
                        >
                          <span className="id">{it.identifier}</span>
                          <span className="ttl">{it.title}</span>
                          <span className="proj">{it.project_name ?? '未分類'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* 每週完成趨勢 + 各 Project 完成量 */}
              <div className="stats-two-col">
                <section className="stats-card" aria-label="每週完成趨勢">
                  <div className="stats-card-hd">
                    <h2 className="stats-card-title">每週完成趨勢</h2>
                    <span className="stats-card-meta">近 {data.weekly_trend.length} 週</span>
                  </div>
                  <div className="weekly-chart">
                    {(() => {
                      const maxVal = Math.max(1, ...data.weekly_trend.map((b) => b.count));
                      return data.weekly_trend.map((b) => {
                        const pct = Math.round((b.count / maxVal) * 100);
                        return (
                          <div
                            key={b.start_date}
                            className="wk-col"
                            onMouseEnter={(e) => { showTip(e, `${b.start_date} ~ ${b.end_date}・完成 ${String(b.count)} 張`); }}
                            onMouseLeave={hideTip}
                          >
                            <span className="wk-val">{b.count}</span>
                            <div className="wk-bar-wrap">
                              <div className="wk-bar" style={{ height: `${String(pct)}%` }} />
                            </div>
                            <span className="wk-lbl">{b.label}</span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </section>

                <section className="stats-card" aria-label="各 Project 完成量">
                  <div className="stats-card-hd">
                    <h2 className="stats-card-title">各 Project 完成量</h2>
                    <span className="stats-card-meta">前 6 名</span>
                  </div>
                  {data.by_project.length === 0 ? (
                    <div className="day-empty">這個區間沒有完成的票</div>
                  ) : (
                    <div className="hbar-list">
                      {(() => {
                        const top = data.by_project.slice(0, 6);
                        const maxVal = Math.max(1, top[0]?.count ?? 1);
                        return top.map((p) => {
                          const pct = Math.round((p.count / maxVal) * 100);
                          const color = projectColorVar(p.project_id);
                          const dotClass = p.project_id === null ? '' : projectColorClass(p.project_id);
                          return (
                            <div key={p.project_id === null ? 'none' : String(p.project_id)} className="hbar-row">
                              <div className="hbar-top">
                                {p.project_id === null ? (
                                  <span className="hbar-name">
                                    <span className="nl-pdot" style={{ background: color }} aria-hidden="true" />
                                    {p.project_name}
                                  </span>
                                ) : (
                                  <Link className="hbar-name" to={`/projects/${String(p.project_id)}`}>
                                    <span className={`nl-pdot ${dotClass}`} aria-hidden="true" />
                                    {p.project_name}
                                  </Link>
                                )}
                                <span className="hbar-num">{p.count} 張</span>
                              </div>
                              <div className="hbar-track">
                                <div className="hbar-fill" style={{ width: `${String(pct)}%`, background: color }} />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </section>
              </div>

              {/* 人機協作分工 + 24 小時活動分布 */}
              <div className="stats-two-col">
                <section className="stats-card" aria-label="人機協作分工">
                  <div className="stats-card-hd">
                    <h2 className="stats-card-title">人機協作分工</h2>
                    <span className="stats-card-meta">{rangeMeta?.actorSub}</span>
                  </div>
                  {data.actors.length === 0 ? (
                    <div className="day-empty">這個區間沒有留言或狀態推進紀錄</div>
                  ) : (
                    <div className="hbar-list">
                      {(() => {
                        const top = data.actors.slice(0, 6);
                        const maxVal = Math.max(1, top[0]?.count ?? 1);
                        return top.map((a) => {
                          const pct = Math.round((a.count / maxVal) * 100);
                          return (
                            <div key={a.name} className="hbar-row">
                              <div className="hbar-top">
                                <span className="hbar-name">
                                  {a.name}
                                  <span className={`badge-role ${a.is_human ? 'badge-human' : 'badge-agent'}`}>
                                    {a.is_human ? '人' : 'AI'}
                                  </span>
                                </span>
                                <span className="hbar-num">{a.count} 次</span>
                              </div>
                              <div className="hbar-track">
                                <div
                                  className="hbar-fill"
                                  style={{
                                    width: `${String(pct)}%`,
                                    background: a.is_human ? 'var(--color-primary)' : 'var(--stats-agent-solid)',
                                  }}
                                />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </section>

                <section className="stats-card" aria-label="24 小時活動分布">
                  <div className="stats-card-hd">
                    <h2 className="stats-card-title">24 小時活動分布</h2>
                    <span className="stats-card-meta">{formatTzLabel(data.tz_offset)}</span>
                  </div>
                  <div className="hour-chart">
                    {(() => {
                      const totals = data.hours.human.map((h, i) => h + (data.hours.agent[i] ?? 0));
                      const maxVal = Math.max(1, ...totals);
                      return Array.from({ length: 24 }, (_, h) => {
                        const hu = data.hours.human[h] ?? 0;
                        const ag = data.hours.agent[h] ?? 0;
                        const huPct = Math.round((hu / maxVal) * 100);
                        const agPct = Math.round((ag / maxVal) * 100);
                        const hLabel = `${String(h).padStart(2, '0')}:00`;
                        return (
                          <div
                            key={h}
                            className="hr-col"
                            onMouseEnter={(e) => { showTip(e, `${hLabel}・${data.owner} ${String(hu)} 次 / Agent ${String(ag)} 次`); }}
                            onMouseLeave={hideTip}
                          >
                            <div className="hr-stack">
                              {ag > 0 && <div className="hr-seg-agent" style={{ height: `${String(Math.max(3, agPct))}%` }} />}
                              {hu > 0 && <div className="hr-seg-human" style={{ height: `${String(Math.max(3, huPct))}%` }} />}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                  <div className="hr-axis" aria-hidden="true">
                    <span>00:00</span>
                    <span>06:00</span>
                    <span>12:00</span>
                    <span>18:00</span>
                    <span>23:00</span>
                  </div>
                  <div className="hr-legend">
                    <span>
                      <i className="dot-sm" style={{ background: 'var(--color-primary)' }} />
                      {data.owner}
                    </span>
                    <span>
                      <i className="dot-sm" style={{ background: 'var(--stats-agent-solid)' }} />
                      Agent
                    </span>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </div>

      {tip !== null && (
        <div className="stats-tooltip" style={{ left: `${String(tip.x)}px`, top: `${String(tip.y)}px` }}>
          {tip.text}
        </div>
      )}
    </>
  );
}
