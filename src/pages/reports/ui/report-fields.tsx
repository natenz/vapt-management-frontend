import { zodResolver } from "@hookform/resolvers/zod";
import { Download } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { assetTypeLabel } from "@/entities/project";
import { REPORT_TYPES, type ReportForm, type ReportFormData } from "@/entities/report";
import { Button } from "@/shared/ui/button";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "@/shared/ui/tabs";
import type { ReportRequest } from "./report-generator";

const name = z.string().trim().max(150, "A name can be at most 150 characters");
const schema = z.object({
  report_type: z.enum(REPORT_TYPES),
  version: z.string().trim().min(1, "Version is required").max(20, "Version can be at most 20 characters"),
  report_date: z.string().min(1, "Report date is required"),
  writer_name: name,
  consultant_1: name,
  consultant_2: name,
  pm_name: name,
});

/** Nama yang tertulis di lembar pengesahan. Boleh kosong, supaya bisa ditulis tangan. */
const SIGNERS = [
  ["writer_name", "Technical Writer"],
  ["consultant_1", "Cybersecurity Consultant 1"],
  ["consultant_2", "Cybersecurity Consultant 2"],
  ["pm_name", "Project Manager"],
] as const;

type Props = {
  data: ReportFormData;
  /** Permintaan yang previewnya sedang tampil, untuk tahu apakah form sudah berubah lagi. */
  previewed?: ReportRequest;
  previewing: boolean;
  downloading: boolean;
  onPreview: (request: ReportRequest) => void;
  onDownload: (request: ReportRequest) => void;
};

export function ReportFields({ data, previewed, previewing, downloading, onPreview, onDownload }: Props) {
  const { project, assets } = data;
  const [scope, setScope] = useState("project");
  const [assetId, setAssetId] = useState(assets[0]?.assets_id);
  const { register, control, handleSubmit, formState: { errors } } = useForm<ReportForm>({
    resolver: zodResolver(schema),
    defaultValues: data.form,
  });
  const values = { ...data.form, ...useWatch({ control }) };

  const chosen = scope === "asset" ? assets.find((a) => a.assets_id === assetId) : undefined;
  const asset = chosen && { id: chosen.assets_id, name: chosen.asset_name };
  const request = (form: ReportForm): ReportRequest => ({
    projectId: project.project_id,
    projectName: project.project_name,
    asset,
    form,
  });
  const busy = previewing || downloading;
  const changed = previewed && (previewed.asset?.id !== asset?.id
    || (Object.keys(data.form) as (keyof ReportForm)[]).some((key) => values[key].trim() !== previewed.form[key]));

  return (
    <form noValidate onSubmit={handleSubmit((form) => onPreview(request(form)))}>
      <FieldGroup>
        <Tabs value={scope} onValueChange={setScope} className="flex flex-col gap-2">
          <span className="text-title-sm text-ink">Report for</span>
          <SegmentedTabsList aria-label="Report for" className="h-10 w-full">
            <SegmentedTabsTrigger value="project" className="flex-1">Whole project</SegmentedTabsTrigger>
            <SegmentedTabsTrigger value="asset" className="flex-1" disabled={assets.length === 0}>One asset</SegmentedTabsTrigger>
          </SegmentedTabsList>
          <TabsContent value="asset" className="mt-0">
            <Select value={String(assetId)} onValueChange={(id) => setAssetId(Number(id))}>
              <SelectTrigger aria-label="Asset" className="[&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-80">
                {assets.map((a) => (
                  <SelectItem key={a.assets_id} value={String(a.assets_id)}>{a.asset_name} ({assetTypeLabel(a.asset_type)})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </TabsContent>
        </Tabs>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-4">
          <Field label="Report type">
            {(f) => (
              <Controller
                control={control}
                name="report_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id={f.id}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {REPORT_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </Field>
          <Field label="Version" error={errors.version?.message}>{(f) => <Input {...f} {...register("version")} />}</Field>
        </div>
        <Field label="Report date" error={errors.report_date?.message}>
          {(f) => <Input type="date" {...f} {...register("report_date")} />}
        </Field>

        <h3 className="border-t border-border pt-4 text-title-sm text-ink">Approval sheet</h3>
        {SIGNERS.map(([key, label]) => (
          <Field key={key} label={label} error={errors[key]?.message}>
            {(f) => <Input autoComplete="off" placeholder="Name" {...f} {...register(key)} />}
          </Field>
        ))}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="solid" loading={previewing} disabled={busy}>Preview report</Button>
          <Button
            type="button"
            variant="outline"
            leadingIcon={<Download />}
            loading={downloading}
            disabled={busy}
            onClick={handleSubmit((form) => onDownload(request(form)))}
          >
            Download Word
          </Button>
        </div>
        {changed ? (
          <p role="status" className="text-body-sm text-ink-secondary">
            The form changed after this preview. Choose Preview report to update it.
          </p>
        ) : null}
      </FieldGroup>
    </form>
  );
}
