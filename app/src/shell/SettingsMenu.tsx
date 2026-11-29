// 桌面側欄左下的 Settings（NX-286 追加，照早期設計原型，未收進公開版）：齒輪＋Settings，按下往上展開
// 「連線與設定」、外觀、登出。用展開按鈕（aria-expanded）而不是 role="menu"，因為裡面有外觀的分段按鈕，
// Tab 可以照順序走過每一項。Esc 關閉並回到 Settings 按鈕；點外面或進了「連線與設定」也關閉。
// 按鈕在展開區前面（DOM 順序），Enter 展開後按 Tab 就進到第一項；展開區用 CSS 疊在按鈕上方。
// 收合時內容用 hidden 留在 DOM（SSR 測試看得到、輔助技術看不到）。手機「更多」不用這個元件。
import { useEffect, useId, useRef, useState } from 'react';
import { LogoutButton } from '../auth/Login';
import { ThemeSwitch } from '../theme/ThemeSwitch';
import { Icon } from '../ui/Icon';
import { NavItem } from './NavSections';

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (rootRef.current?.contains(e.target as Node) === true) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', onPointer, true);
    return () => { document.removeEventListener('pointerdown', onPointer, true); };
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="nl-settings" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className="nl-nav-item nl-settings-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => { setOpen((v) => !v); }}
      >
        <Icon name="gear" />
        <span className="lbl">Settings</span>
      </button>
      <div className="nl-settings-panel" id={panelId} hidden={!open}>
        <NavItem to="/settings" icon="settings" onNavigate={() => { setOpen(false); }}>
          連線與設定
        </NavItem>
        <div className="theme">
          <span className="lbl">
            外觀
          </span>
          <ThemeSwitch />
        </div>
        <LogoutButton />
      </div>
    </div>
  );
}
