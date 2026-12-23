import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { createFinding, SEVERITIES, type Finding } from "@/entities/finding";
import { assetTypeLabel, type ProjectDetail } from "@/entities/project";
import type { ReportAsset } from "@/entities/report";
import { hasRole } from "@/entities/user";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

type Props = {
  project: ProjectDetail;
  assets: ReportAsset[];
  /** Asset yang sedang dipilih di daftar isi. */
  assetId?: number;
  open: boolean;
  onClose: () => void;
  onAdded: (finding: Finding) => void;
};

/** Isian paling sedikit untuk temuan baru; sisanya ditulis di editornya. */
export function AddFindingDialog({ open, onClose, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent size="sm" persistent>
        <DialogHeader><DialogTitle>Add finding</DialogTitle></DialogHeader>
        <AddFindingForm onClose={onClose} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function AddFindingForm({ project, assets, assetId, onClose, onAdded }: Omit<Props, "open">) {
  const pentesters = project.resources.flatMap(({ user }) =>
    user?.sys_user && hasRole(user.sys_user, "pentester") ? [{ id: user.sys_user.sys_user_id, name: user.full_name }] : []);
  const first = assets.find((a) => a.assets_id === assetId) ?? assets[0];
  const [draft, setDraft] = useState({
    title: "",
    asset: first ? String(first.assets_id) : "",
    severity: "",
    finder: pentesters.length === 1 ? String(pentesters[0]!.id) : "",
  });
  const [checked, setChecked] = useState(false);
  const title = draft.title.trim();
  const errors = checked ? {
    title: !title ? "Enter a title" : title.length > 255 ? "A title can be at most 255 characters" : undefined,
    asset: draft.asset ? undefined : "Choose the asset",
    severity: draft.severity ? undefined : "Choose the severity",
    finder: draft.finder ? undefined : "Choose who found it",
  } : {};
  const set = (patch: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...patch }));

  const add = useMutation({
    mutationFn: () => createFinding(project.project_id, { custom_title: title, asset_id: Number(draft.asset), severity: draft.severity, pentester_id: Number(draft.finder) }),
    onSuccess: onAdded,
  });
  const missing = assets.length === 0 ? "This project has no assets yet. Add one in the Asset tab first."
    : pentesters.length === 0 ? "No pentester is on this project's team yet. Add one in the Asset tab first." : undefined;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setChecked(true);
        if (title && title.length <= 255 && draft.asset && draft.severity && draft.finder) add.mutate();
      }}
    >
      <DialogDescription className="mt-2">You write the rest in the editor.</DialogDescription>
      <FieldGroup className="mt-5">
        {missing ? <Alert tone="warning" compact title={missing} /> : null}
        <Field label="Title" error={errors.title}>
          {(f) => <Input {...f} autoComplete="off" value={draft.title} onChange={(e) => set({ title: e.target.value })} />}
        </Field>
        <Choice label="Asset" placeholder="Choose the asset" error={errors.asset} value={draft.asset} onChange={(asset) => set({ asset })} options={assets.map((a) => [String(a.assets_id), `${a.asset_name} (${assetTypeLabel(a.asset_type)})`])} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice label="Severity" placeholder="Choose" error={errors.severity} value={draft.severity} onChange={(severity) => set({ severity })} options={SEVERITIES.map((s) => [s, s])} />
          <Choice label="Found by" placeholder="Choose" error={errors.finder} value={draft.finder} onChange={(finder) => set({ finder })} options={pentesters.map((p) => [String(p.id), p.name])} />
        </div>
        {add.error ? <Alert tone="error" compact title="Could not add the finding">{add.error.message}</Alert> : null}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="quiet" disabled={add.isPending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="solid" loading={add.isPending} disabled={add.isPending || missing !== undefined}>Add finding</Button>
      </DialogFooter>
    </form>
  );
}

type ChoiceProps = { label: string; placeholder: string; error?: string; value: string; onChange: (value: string) => void; options: [string, string][] };

function Choice({ label, placeholder, error, value, onChange, options }: ChoiceProps) {
  return (
    <Field label={label} error={error} className="min-w-0">
      {(f) => (
        <Select value={value} onValueChange={onChange} disabled={options.length === 0}>
          <SelectTrigger {...f} className="[&>span]:truncate"><SelectValue placeholder={placeholder} /></SelectTrigger>
          <SelectContent className="max-h-72">{options.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
        </Select>
      )}
    </Field>
  );
}
