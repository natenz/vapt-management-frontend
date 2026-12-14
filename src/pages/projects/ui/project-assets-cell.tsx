import { ArrowUpRight, Box, Globe, Network, Smartphone, Webhook, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { assetIdentity, assetTypeLabel, type Project } from "@/entities/project";
import { useAccess } from "@/entities/session";
import { normalizeAssetType, type AssetType } from "@/shared/lib/asset-type";
import { plural } from "@/shared/lib/plural";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

type AssetBrief = NonNullable<Project["assets"]>[number];

const ICON: Record<AssetType, LucideIcon> = { web: Globe, api: Webhook, mobile: Smartphone, network: Network };
const SHOWN = 2;

function iconOf(asset: AssetBrief): LucideIcon {
  const type = normalizeAssetType(asset.asset_type);
  return type ? ICON[type] : Box;
}

function AssetChip({ asset }: { asset: AssetBrief }) {
  const Icon = iconOf(asset);
  return (
    <span className="inline-flex max-w-32 items-center gap-1.5 rounded-xs bg-project-chip-bg px-2 py-0.5 text-xs text-project-chip-fg min-[1440px]:max-w-44">
      <Icon className="size-3 shrink-0 opacity-70" role="img" aria-label={assetTypeLabel(asset.asset_type)} />
      <span className="truncate" title={asset.asset_name}>
        {asset.asset_name}
      </span>
    </span>
  );
}

/** Satu asset di popover: alamat, mandays, dan pentester ikut bila server mengirimnya. */
function AssetRow({ asset, to }: { asset: AssetBrief; to?: string }) {
  const Icon = iconOf(asset);
  const identity = assetIdentity(asset);
  const work = [
    asset.mandays == null ? null : `${asset.mandays} MD`,
    asset.pentesters == null ? null : asset.pentesters.join(", ") || "Not assigned",
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-2.5 px-1.5 py-2">
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-xs bg-surface-subtle text-ink-secondary" aria-hidden>
        <Icon className="size-3.5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-sm text-ink" title={asset.asset_name}>
          {asset.asset_name}
        </span>
        <span className="truncate text-caption text-ink-muted" title={identity === "-" ? undefined : identity}>
          {[assetTypeLabel(asset.asset_type), identity === "-" ? null : identity].filter(Boolean).join(" · ")}
        </span>
        {work.length > 0 ? <span className="truncate text-caption text-ink-muted tabular">{work.join(" · ")}</span> : null}
      </span>
      {to ? (
        <Link
          to={to}
          aria-label={`Open asset ${asset.asset_name}`}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-xs text-ink-muted hover:bg-surface-subtle hover:text-ink focus-ring"
        >
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </li>
  );
}

/** Asset yang diuji di sebuah proyek: dua pertama sebagai chip; semuanya, beserta detailnya, di popover. */
export function ProjectAssetsCell({ project }: { project: Project }) {
  const access = useAccess();
  const assets = project.assets ?? [];
  if (assets.length === 0) return <span className="text-caption text-ink-muted">No assets yet</span>;
  const rest = assets.length - SHOWN;
  const to = access.can("assets") ? `/projects/${project.project_id}/assets` : undefined;
  const total = plural(assets.length, "asset");

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          // Klik baris membuka proyek; tombol ini hanya membuka daftar.
          onClick={(e) => e.stopPropagation()}
          aria-label={`Show all ${total} of ${project.project_name}`}
          className="flex w-fit flex-wrap items-center gap-1.5 rounded-xs text-left focus-ring"
        >
          {assets.slice(0, SHOWN).map((a) => (
            <AssetChip key={a.assets_id} asset={a} />
          ))}
          {rest > 0 ? (
            <span className="inline-flex items-center rounded-xs border border-border bg-surface-subtle px-1.5 py-0.5 text-xs text-ink-secondary">
              {`+${rest} more`}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3 sm:w-96" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex min-w-0 flex-col">
            <span className="text-body-sm font-medium text-ink">Assets</span>
            <span className="truncate text-caption text-ink-muted">{`${project.project_name} · ${total}`}</span>
          </div>
          <PopoverClose className="-mr-1 size-7 text-ink-muted hover:text-ink" />
        </div>
        <ul className="-mx-1 max-h-64 divide-y divide-border overflow-y-auto px-1">
          {assets.map((a) => (
            <AssetRow key={a.assets_id} asset={a} to={to} />
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
