import { describe, expect, it } from 'vitest';
import { buildHeatmap, defaultSelectedDay, formatTzLabel, levelOf } from './heatmap';

describe('stats heatmap helpers', () => {
  it('levelOf 依模式計算 0..4 色階', () => {
    expect(levelOf(0, 'done')).toBe(0);
    expect(levelOf(1, 'done')).toBe(1);
    expect(levelOf(3, 'done')).toBe(2);
    expect(levelOf(6, 'done')).toBe(3);
    expect(levelOf(9, 'done')).toBe(4);

    expect(levelOf(0, 'activity')).toBe(0);
    expect(levelOf(4, 'activity')).toBe(1);
    expect(levelOf(5, 'activity')).toBe(2);
    expect(levelOf(12, 'activity')).toBe(3);
    expect(levelOf(25, 'activity')).toBe(4);
  });

  it('buildHeatmap 產生 52 週（364 格），標記未來日並累計總數', () => {
    const doneByDay = {
      '2026-11-26': [
        { identifier: 'NX-1', title: 'A', project_id: 1, project_name: 'P', completed_at: '2026-11-26T08:00:00Z' },
        { identifier: 'NX-2', title: 'B', project_id: 1, project_name: 'P', completed_at: '2026-11-26T09:00:00Z' },
      ],
      '2026-11-27': [
        { identifier: 'NX-3', title: 'C', project_id: null, project_name: null, completed_at: '2026-11-27T01:00:00Z' },
      ],
    };
    const activityByDay = { '2026-11-26': 15, '2026-11-27': 4 };

    // 2026-11-27 是星期五，所以 2026-11-28（週六）應為未來格
    const doneGrid = buildHeatmap('2026-11-27', doneByDay, activityByDay, 'done');
    expect(doneGrid.weeks).toBe(52);
    expect(doneGrid.cells).toHaveLength(52 * 7);
    expect(doneGrid.totalCount).toBe(3);
    expect(doneGrid.cells.at(-1)?.date).toBe('2026-11-28');
    expect(doneGrid.cells.at(-1)?.isFuture).toBe(true);
    expect(doneGrid.months.length).toBeGreaterThanOrEqual(10);

    const actGrid = buildHeatmap('2026-11-27', doneByDay, activityByDay, 'activity');
    expect(actGrid.totalCount).toBe(19);
    const nov26 = actGrid.cells.find((c) => c.date === '2026-11-26');
    expect(nov26?.level).toBe(3);
  });

  it('defaultSelectedDay 選最近有完成票的一天，沒有就退回今天', () => {
    expect(
      defaultSelectedDay('2026-11-27', {
        '2026-11-20': [{ identifier: 'NX-1', title: 'A', project_id: null, project_name: null, completed_at: '' }],
        '2026-11-26': [{ identifier: 'NX-2', title: 'B', project_id: null, project_name: null, completed_at: '' }],
      }),
    ).toBe('2026-11-26');
    expect(defaultSelectedDay('2026-11-27', {})).toBe('2026-11-27');
  });

  it('formatTzLabel 正確格式化常見與特殊時區', () => {
    expect(formatTzLabel(480)).toBe('台北時間（UTC+8）');
    expect(formatTzLabel(0)).toBe('UTC+0');
    expect(formatTzLabel(-300)).toBe('UTC-5');
    expect(formatTzLabel(330)).toBe('UTC+5:30');
  });
});
