import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { getCveGuidance, getCwe, listCves } from "../api";
import { combineGuidance, cweTexts, type SourceTexts } from "../model/fill-sources";

type FillProps = { onFill: (texts: SourceTexts) => void };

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

/** Isi teks dari CVE yang dipilih (semuanya digabung). Tanpa CVE tombolnya tidak ada. */
export function FillFromCveButton({ cveIds, onFill }: FillProps & { cveIds: string[] }) {
  const queryClient = useQueryClient();
  const fill = useMutation({
    mutationFn: async () => {
      const rows = await queryClient.fetchQuery({ queryKey: ["cves"], queryFn: listCves, staleTime: 60_000 });
      const out = [];
      // Berurutan: server membatasi permintaan ke NVD.
      for (const id of cveIds) {
        const row = rows.find((r) => r.cve_id === id);
        if (row) out.push(await getCveGuidance(row.id));
      }
      if (out.length === 0) throw new Error("These CVEs are not in the CVE list.");
      return combineGuidance(out);
    },
    onSuccess: (texts) => onFill(texts),
  });
  if (cveIds.length === 0) return null;
  return <FillButton label="Fill from CVE" pending={fill.isPending} error={fill.error?.message} onClick={() => fill.mutate()} />;
}

/** Isi teks dari pustaka CWE yang tersimpan di server. Tanpa CWE tombolnya tidak ada. */
export function FillFromCweButton({ cwe, onFill }: FillProps & { cwe: string }) {
  const id = Number(/^(?:CWE-)?(\d+)$/i.exec(cwe.trim())?.[1] ?? 0);
  const fill = useMutation({ mutationFn: async () => cweTexts(await getCwe(id)), onSuccess: (texts) => onFill(texts) });
  if (!id) return null;
  return <FillButton label="Fill from CWE" pending={fill.isPending} error={fill.error?.message} onClick={() => fill.mutate()} />;
}
