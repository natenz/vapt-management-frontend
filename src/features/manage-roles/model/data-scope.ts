import type { DataScope } from "@/entities/user";

/** Cakupan proyek sebuah role, seperti yang dipakai BE (ms_roles.data_scope). */
export const DATA_SCOPE_LABEL: Record<DataScope, string> = {
  assigned: "Projects they are assigned to",
  own_pm: "Projects they lead as PM",
  all: "All projects",
};

export const DATA_SCOPE_OPTIONS = (Object.entries(DATA_SCOPE_LABEL) as [DataScope, string][]).map(
  ([value, label]) => [value, label] as const,
);
