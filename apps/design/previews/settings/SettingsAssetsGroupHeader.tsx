import { cn } from '@repo/ui-core';

import { ASSET_GROUP_VISUALS } from '@/previews/assets/asset-group-visuals';
import type { AssetGroupMeta } from '@/previews/assets/assets-model';

type SettingsAssetsGroupHeaderProps = {
  meta: AssetGroupMeta;
  count: number;
};

export const SettingsAssetsGroupHeader = ({ meta, count }: SettingsAssetsGroupHeaderProps) => {
  const visual = ASSET_GROUP_VISUALS[meta.key];
  const GroupIcon = visual.icon;

  return (
    <div className={cn('flex items-center justify-between gap-2 border-b border-border px-3 py-2', visual.headerBgClass)}>
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', visual.iconBoxClass)}>
          <GroupIcon aria-hidden="true" className="size-4" />
        </span>
        <span className="truncate text-xs font-bold text-foreground">{meta.label}</span>
      </div>
      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{count}건</span>
    </div>
  );
};
