import { Box, Globe, Network, Smartphone, Webhook, type LucideIcon } from "lucide-react";
import { assetTypeLabel, type Project } from "@/entities/project";
import { normalizeAssetType, type AssetType } from "@/shared/lib/asset-type";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

type AssetBrief = NonNullable<Project["assets"]>[number];

const ICON: Record<AssetType, LucideIcon> = { web: Globe, api: Webhook, mobile: Smartphone, network: Network };
const SHOWN = 2;

function AssetLine({ asset }: { asset: AssetBrief }) {
  const type = normalizeAssetType(asset.asset_type);
  const Icon = type ? ICON[type] : Box;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-body-sm text-ink">
      <Icon className="size-3.5 shrink-0 text-ink-muted" role="img" aria-label={assetTypeLabel(asset.asset_type)} />
      <span className="max-w-32 truncate min-[1440px]:max-w-44" title={asset.asset_name}>
        {asset.asset_name}
      </span>
    </span>
  );
}

/** Asset yang diuji di sebuah proyek: dua nama pertama, sisanya di popover. */
export function ProjectAssetsCell({ project }: { project: Project }) {
  const assets = project.assets ?? [];
  if (assets.length === 0) return <span className="text-caption text-ink-muted">No assets yet</span>;
  const rest = assets.length - SHOWN;
  return (
    <span className="flex flex-col gap-0.5">
      {assets.slice(0, SHOWN).map((a) => (
        <AssetLine key={a.assets_id} asset={a} />
      ))}
      {rest > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              // Klik baris membuka proyek; tombol ini hanya membuka daftar.
              onClick={(e) => e.stopPropagation()}
              aria-label={`Show all ${assets.length} assets of ${project.project_name}`}
              className="w-fit rounded-xs text-caption text-brand focus-ring"
            >
              {`+${rest} more`}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="flex w-64 flex-col gap-1.5 p-3" onClick={(e) => e.stopPropagation()}>
            {assets.map((a) => (
              <AssetLine key={a.assets_id} asset={a} />
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  );
}
