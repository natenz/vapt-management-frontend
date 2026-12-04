import { CATALOG_TYPE_LABEL } from "@/entities/catalog";
import { ASSET_TYPES, type AssetType } from "@/shared/lib/asset-type";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

type Props = {
  selected: AssetType | "";
  onSelect: (type: AssetType | "") => void;
};

/** Saringan cepat per tipe asset. Entri untuk semua tipe ikut tampil di tiap saringan. */
export function CatalogTypeChips({ selected, onSelect }: Props) {
  return (
    <div role="group" aria-label="Filter by asset type" className="flex flex-wrap gap-2">
      {(["", ...ASSET_TYPES] as const).map((type) => (
        <Button
          key={type}
          type="button"
          variant={selected === type ? "outline" : "quiet"}
          aria-pressed={selected === type}
          className={cn("h-9 px-3 text-xs", selected !== type && "border border-border")}
          onClick={() => onSelect(type)}
        >
          {type ? CATALOG_TYPE_LABEL[type] : "All"}
        </Button>
      ))}
    </div>
  );
}
