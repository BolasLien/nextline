import { Link } from 'react-router';
import { PageHeader } from '../shell/AppShell';
import { EmptyState } from '../ui/states';

// 找不到的網址。原本的「設定尚未完成」空頁在 NX-286 換成 settings/SettingsPage.tsx。
export function NotFoundPage() {
  return (
    <>
      <PageHeader title="找不到" />
      <div className="view">
        <EmptyState icon="search" title="找不到這一頁" action={<Link className="nl-btn nl-btn--secondary" to="/">回看板</Link>}>
          網址錯誤，或頁面已移除。
        </EmptyState>
      </div>
    </>
  );
}
