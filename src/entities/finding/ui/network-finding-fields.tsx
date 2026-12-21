import { Fragment, type ReactNode } from "react";
import type { FieldValues, Path, UseFormRegister } from "react-hook-form";
import { Field, Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { NETWORK_TEXT_FIELDS, type NetworkFindingValues } from "../model/network-finding";

export function NetworkFindingFields<T extends FieldValues>({ register, errors, cweField, afterDescription, fieldAction }: {
  register: UseFormRegister<T>;
  errors: Partial<Record<keyof NetworkFindingValues, { message?: string }>>;
  cweField?: ReactNode;
  afterDescription?: ReactNode;
  /** Tombol sumber di samping label Description, Impact, Recommendation, dan References. */
  fieldAction?: (field: "description" | "impact" | "recommendation" | "references", label: string) => ReactNode;
}) {
  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Device Name" error={errors.device_name?.message}>{(f) => <Input {...f} maxLength={255} {...register("device_name" as Path<T>)} />}</Field>
      <Field label="IP" error={errors.ip_address?.message}>{(f) => <Input {...f} placeholder="192.0.2.10 or 2001:db8::1" {...register("ip_address" as Path<T>)} />}</Field>
    </div>
    {NETWORK_TEXT_FIELDS.map(([key, label, max]) => <Fragment key={key}>
      <Field label={label} labelMeta={key === "description" || key === "impact" || key === "recommendation" || key === "references" ? fieldAction?.(key, label) : undefined} error={errors[key]?.message}>{(f) => <Textarea {...f} rows={3} maxLength={max} {...register(key as Path<T>)} />}</Field>
      {key === "description" ? afterDescription : null}
    </Fragment>)}
    {cweField ?? <Field label="CWE" error={errors.cwe?.message} helper="Example: CWE-200. You can enter more than one CWE reference.">{(f) => <Input {...f} maxLength={255} {...register("cwe" as Path<T>)} />}</Field>}
  </>;
}
