import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, MinusCircle } from "lucide-react";
import { useState } from "react";
import { CATALOG_TYPE_LABEL, importCatalog, type CatalogImport } from "@/entities/catalog";
import { ASSET_TYPES } from "@/shared/lib/asset-type";
import { plural } from "@/shared/lib/plural";
import { Alert } from "@/shared/ui/alert";
import { StatusChip } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, Input } from "@/shared/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { notify } from "@/shared/ui/toast";

type Row = CatalogImport["rows"][number];

// Di layar kecil cukup nomor baris, judul, dan hasilnya.
const WIDE_ONLY = "hidden sm:table-cell";
const WRAP = "whitespace-normal text-left";

const typeText = (types: string[]) =>
  types.length ? ASSET_TYPES.filter((t) => types.includes(t)).map((t) => CATALOG_TYPE_LABEL[t]).join(", ") : "All types";

function RowResult({ row }: { row: Row }) {
  if (row.result === "new") {
    return row.warnings.length ? (
      <StatusChip className={WRAP} tone="warning" icon={<AlertTriangle />}>{`New, ${row.warnings.join(", ")}`}</StatusChip>
    ) : (
      <StatusChip className={WRAP} tone="success" icon={<Check />}>
        New
      </StatusChip>
    );
  }
  const reason = row.reason ?? "";
  if (row.result === "duplicate") {
    return (
      <StatusChip className={WRAP} tone="neutral" icon={<MinusCircle />}>
        {reason === "already in the catalog" ? "Already in catalog" : reason.charAt(0).toUpperCase() + reason.slice(1)}
      </StatusChip>
    );
  }
  return <span className="text-caption text-error">{reason}</span>;
}

/** Impor katalog dari CSV: pilih berkas, lihat pratinjau dari server, baru simpan. */
export function ImportCatalogDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const preview = useMutation({ mutationFn: (chosen: File) => importCatalog(chosen, true) });
  const save = useMutation({
    mutationFn: (chosen: File) => importCatalog(chosen, false),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      notify.success(`${plural(res.imported, "entry", "entries")} added to the catalog`);
      onOpenChange(false);
    },
  });

  const result = preview.data;
  const error = preview.error ?? save.error;

  return (
    <Dialog open={open} onOpenChange={(next) => (next || !save.isPending) && onOpenChange(next)}>
      <DialogContent size="lg" className="max-h-[90dvh] max-w-4xl overflow-y-auto p-5 sm:p-8">
        <DialogHeader>
          <DialogTitle>Import CSV</DialogTitle>
          <DialogDescription>
            Check the preview first. Rows already in the catalog are skipped, nothing is overwritten.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex min-w-0 flex-col gap-4">
          <Field
            label="CSV file"
            helper="Required columns: Vulnerability Name (or Title) and Severity. Also read: Asset Types, CVSS, Description, Impact, Recommendation, References, CWE. At most 500 rows and 1 MB."
          >
            {(f) => (
              <Input
                {...f}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setFile(chosen);
                  save.reset();
                  if (chosen) preview.mutate(chosen);
                  else preview.reset();
                }}
              />
            )}
          </Field>

          {preview.isPending ? <p role="status" className="text-body-sm text-ink-muted">Reading the file…</p> : null}
          {error ? (
            <Alert tone="error" title="Could not import" compact>
              {error.message}
            </Alert>
          ) : null}

          {result ? (
            <>
              <div className="max-h-[45dvh] min-w-0 overflow-auto">
                <Table boxed aria-label="Import preview">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-2 sm:px-4">Row</TableHead>
                      <TableHead className="px-2 sm:px-4">Title</TableHead>
                      <TableHead className={WIDE_ONLY}>Applies to</TableHead>
                      <TableHead className={WIDE_ONLY}>Severity</TableHead>
                      <TableHead className={WIDE_ONLY}>CWE</TableHead>
                      <TableHead className="px-2 sm:px-4">Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.rows.map((row) => (
                      <TableRow key={row.row}>
                        <TableCell numeric className="px-2 sm:px-4">{row.row}</TableCell>
                        <TableCell className="px-2 sm:px-4">{row.title || "-"}</TableCell>
                        <TableCell className={WIDE_ONLY}>{row.result === "new" ? typeText(row.asset_types) : "-"}</TableCell>
                        <TableCell className={WIDE_ONLY}>{row.severity || "-"}</TableCell>
                        <TableCell className={WIDE_ONLY}>{row.cwe || "-"}</TableCell>
                        <TableCell className="px-2 sm:px-4">
                          <RowResult row={row} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p role="status" className="text-body-sm text-ink-secondary tabular-nums">
                {`${result.new} new · ${result.duplicate} skipped as duplicates · ${result.invalid} with problems`}
              </p>
            </>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {result && result.new === 0 ? <p className="mr-auto text-body-sm text-ink-muted">Nothing new to import.</p> : null}
            <Button type="button" variant="quiet" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {file && result && result.new > 0 ? (
              <Button type="button" variant="solid" loading={save.isPending} onClick={() => save.mutate(file)}>
                {`Import ${plural(result.new, "entry", "entries")}`}
              </Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
