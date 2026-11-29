import { describe, expect, it } from 'vitest';
import { columnEmptyText } from './BoardPage';

describe('看板空欄提示（NX-286）', () => {
  it('一張票都沒有：Todo 說怎麼開第一張票（桌面按 C、手機點右下角＋），其他欄說明欄位用途', () => {
    expect(columnEmptyText('Todo', false, true)).toBe('按 C 建立票。');
    expect(columnEmptyText('Todo', true, true)).toBe('點右下角「＋」建立票。');
    expect(columnEmptyText('In Progress', false, true)).toBe('正在處理的票放在這裡。');
    expect(columnEmptyText('In Review', true, true)).toBe('等待確認結果或回覆修改的票放在這裡。');
    expect(columnEmptyText('Done', false, true)).toBe('結案的票會保留最近 7 天。');
  });

  it('有票之後維持原本的提示（不動有票時的看板）', () => {
    expect(columnEmptyText('Todo', false, false)).toBe('拖曳票到這裡。');
    expect(columnEmptyText('In Review', false, false)).toBe('agent 完成的票顯示在這裡。');
    expect(columnEmptyText('Done', true, false)).toBe('這一欄沒有票。');
    expect(columnEmptyText('Backlog', false, true)).toBe('拖曳票到這裡。');
  });
});
