import type { CreateProjectInput, TestMethod } from "@/entities/project";

/** Nilai form "Buat Template Proyek" setelah lolos validasi skema. */
export type NewProjectValues = {
  project_name: string;
  client_name: string;
  project_code: string;
  start_date: string;
  end_date: string;
  pm_id: string;
  resource_user_ids: number[];
  projected_mandays: string;
  test_method: TestMethod;
  scope_notes: string;
  rules_of_engagement: string;
};

export function toCreateProjectInput(v: NewProjectValues): CreateProjectInput {
  return {
    project_name: v.project_name,
    client_name: v.client_name,
    project_code: v.project_code.toUpperCase(),
    start_date: v.start_date,
    end_date: v.end_date,
    pm_id: Number(v.pm_id),
    projected_mandays: v.projected_mandays ? Number(v.projected_mandays) : 0,
    test_method: v.test_method,
    scope_notes: v.scope_notes.trim(),
    rules_of_engagement: v.rules_of_engagement.trim(),
    assets: [], // aset ditambahkan PM, totalnya dibatasi projected_mandays
    resource_user_ids: v.resource_user_ids,
  };
}
