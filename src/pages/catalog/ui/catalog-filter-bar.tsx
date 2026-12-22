import { X } from "lucide-react";
import { ASSET_TYPES } from "@/shared/lib/asset-type";
import { Button } from "@/shared/ui/button";
import { FacetFilter, type FacetOption } from "@/shared/ui/facet-filter";
import { SearchInput } from "@/shared/ui/input";
import {
  EMPTY_CATALOG_FILTERS,
  hasAnyFilter,
  type CatalogFilters,
} from "../model/catalog-filters";

interface CatalogFilterBarProps {
  filters: CatalogFilters;
  onChange: (next: CatalogFilters) => void;
  severityOptions: FacetOption[];
  typeOptions: FacetOption[];
  /** Kata benda untuk ringkasan jumlah, mis. "kerentanan". */
  noun?: string;
  resultCount: number;
  totalCount: number;
}

export function CatalogFilterBar({
  filters,
  onChange,
  severityOptions,
  typeOptions,
  noun = "vulnerabilities",
  resultCount,
  totalCount,
}: CatalogFilterBarProps) {
  const update = (patch: Partial<CatalogFilters>) => onChange({ ...filters, ...patch });
  const isFiltered = hasAnyFilter(filters);

  return (
    <div
      role="search"
      aria-label="Filter vulnerability catalog"
      className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between"
    >
      {/* Kiri: pencarian + total data */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <SearchInput
          aria-label="Search vulnerability"
          placeholder="Search title, CWE, or recommendation..."
          value={filters.search}
          onChange={(e) => update({ search: e.target.value })}
          className="h-8 sm:w-80"
        />
        <p
          aria-live="polite"
          className="shrink-0 text-xs whitespace-nowrap text-ink-muted tabular-nums"
        >
          {isFiltered
            ? `Showing ${resultCount} of ${totalCount} ${noun}`
            : `${totalCount} ${noun}`}
        </p>
      </div>

      {/* Kanan: reset + filter severity dan tipe asset */}
      <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:shrink-0 lg:justify-end">
        {isFiltered ? (
          <Button
            type="button"
            variant="quiet"
            onClick={() => onChange(EMPTY_CATALOG_FILTERS)}
          >
            <X aria-hidden />
            Reset filters
          </Button>
        ) : null}
        <FacetFilter
          title="Severity"
          options={severityOptions}
          selected={filters.severities}
          onChange={(severities) => update({ severities })}
          emptyText="No severity data yet"
        />
        <FacetFilter
          title="Asset type"
          options={typeOptions}
          selected={filters.types}
          onChange={(next) => update({ types: ASSET_TYPES.filter((t) => next.includes(t)) })}
        />
      </div>
    </div>
  );
}
