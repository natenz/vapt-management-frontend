import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { notify } from "@/shared/ui/toast";
import { getCveGuidance, getCwe, listCves } from "../api";
import { combineCwe, combineGuidance, cweIds, type SourceTexts } from "../model/fill-sources";

type FillProps = { onFill: (texts: SourceTexts) => void };

const FRESH = 5 * 60_000;

/** Teks gabungan semua CVE terpilih. Disimpan sebentar supaya tombol per kolom tidak meminta berulang. */
async function cveTexts(queryClient: QueryClient, ids: readonly string[]) {
  const rows = await queryClient.fetchQuery({ queryKey: ["cves"], queryFn: listCves, staleTime: 60_000 });
  const out = [];
  // Berurutan: server membatasi permintaan ke NVD.
  for (const id of ids) {
    const row = rows.find((r) => r.cve_id === id);
    if (row) out.push(await queryClient.fetchQuery({ queryKey: ["cve-guidance", row.id], queryFn: () => getCveGuidance(row.id), staleTime: FRESH }));
  }
  if (out.length === 0) throw new Error("These CVEs are not in the CVE list.");
  return combineGuidance(out);
}

/** Teks gabungan semua CWE terpilih, plus nama CWE pertama (untuk judul katalog). */
async function cweSource(queryClient: QueryClient, ids: readonly number[]) {
  const rows = await Promise.all(ids.map((id) => queryClient.fetchQuery({ queryKey: ["cwe", id], queryFn: () => getCwe(id), staleTime: FRESH })));
  return { texts: combineCwe(rows), name: rows[0]?.name ?? "" };
}

function FillButton({ label, pending, error, onClick }: { label: string; pending: boolean; error?: string; onClick: () => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Button type="button" variant="outline" leadingIcon={<Download />} loading={pending} className="self-start" onClick={onClick}>
        {label}
      </Button>
      {error ? <Alert tone="error" compact title={error} /> : null}
    </div>
  );
}

/** Isi semua kolom teks dari CVE yang dipilih. Tanpa CVE tombolnya tidak ada. */
export function FillFromCveButton({ cveIds, onFill }: FillProps & { cveIds: string[] }) {
  const queryClient = useQueryClient();
  const fill = useMutation({ mutationFn: () => cveTexts(queryClient, cveIds), onSuccess: (texts) => onFill(texts) });
  if (cveIds.length === 0) return null;
  return <FillButton label="Fill all from CVE" pending={fill.isPending} error={fill.error?.message} onClick={() => fill.mutate()} />;
}

/** Isi semua kolom teks dari pustaka CWE di server. Tanpa CWE tombolnya tidak ada. */
export function FillFromCweButton({ cwe, onFill }: { cwe: string; onFill: (texts: SourceTexts, name: string) => void }) {
  const queryClient = useQueryClient();
  const ids = cweIds(cwe);
  const fill = useMutation({ mutationFn: () => cweSource(queryClient, ids), onSuccess: ({ texts, name }) => onFill(texts, name) });
  if (ids.length === 0) return null;
  return <FillButton label="Fill all from CWE" pending={fill.isPending} error={fill.error?.message} onClick={() => fill.mutate()} />;
}

/** Dua tombol kecil di samping label satu kolom: isi kolom itu saja dari CVE atau CWE. */
export function FieldSourceButtons({ field, label, cveIds, cwe, onPick }: {
  field: keyof SourceTexts;
  label: string;
  cveIds: string[];
  cwe: string;
  onPick: (field: keyof SourceTexts, text: string) => void;
}) {
  const queryClient = useQueryClient();
  const ids = cweIds(cwe);
  const pick = useMutation({
    mutationFn: async (source: "CVE" | "CWE") => (source === "CVE" ? await cveTexts(queryClient, cveIds) : (await cweSource(queryClient, ids)).texts)[field],
    onSuccess: (text, source) => (text ? onPick(field, text) : void notify.info(`The ${source} has no ${label.toLowerCase()} text.`)),
    onError: (error, source) => void notify.info(`Could not fill from the ${source}`, { description: error.message }),
  });
  const sources = [...(cveIds.length > 0 ? ["CVE" as const] : []), ...(ids.length > 0 ? ["CWE" as const] : [])];
  if (sources.length === 0) return null;
  return (
    <span className="inline-flex gap-1">
      {sources.map((source) => (
        <Button key={source} type="button" variant="outline" size="sm" aria-label={`${label} from ${source}`} disabled={pick.isPending} onClick={() => pick.mutate(source)}>
          {source}
        </Button>
      ))}
    </span>
  );
}
