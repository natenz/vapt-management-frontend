import type { z } from "zod";
import {
  assetSchema,
  mandaysSchema,
  projectDetailSchema,
  projectSchema,
  projectStageSchema,
  resourceSchema,
  statusLogSchema,
  statusSchema,
  PROJECT_STATUSES,
  type Asset,
  type Mandays,
  type Project,
  type ProjectDetail,
  type ProjectStage,
  type ProjectStatus,
  type ProjectStatusName,
  type Resource,
} from "@/shared/api/schemas";

export {
  assetSchema,
  mandaysSchema,
  projectDetailSchema,
  projectSchema,
  projectStageSchema,
  resourceSchema,
  statusLogSchema,
  statusSchema,
  PROJECT_STATUSES,
};

export type {
  Asset,
  Mandays,
  Project,
  ProjectDetail,
  ProjectStage,
  ProjectStatus,
  ProjectStatusName,
  Resource,
};

export type StageScheduleInput = {
  stage_id: number;
  owner?: string;
  start_date: string;
  end_date: string;
};

export type { ResourceLoad } from "./load";
export { aggregateLoad, currentMonth, mandaysInMonth, monthLabel } from "./load";

export type StatusLog = z.infer<typeof statusLogSchema>;

export type AssetInput = {
  asset_name: string;
  asset_type: string;
  mandays: number;
  ip_address?: string;
  domain?: string;
  attributes?: Record<string, unknown>;
};

export type CreateProjectInput = {
  project_name: string;
  client_name: string;
  project_code?: string;
  start_date: string;
  end_date: string;
  pm_id: number;
  projected_mandays: number;
  scope_notes?: string;
  rules_of_engagement?: string;
  test_method?: TestMethod;
  assets: AssetInput[];
  resource_user_ids: number[];
};

export type TestMethod = "black_box" | "grey_box" | "white_box";

/** Isian ruang lingkup dan otorisasi yang dikirim lewat PUT /projects/:id; string kosong menghapus isian. */
export type ProjectScopeInput = {
  test_method: TestMethod;
  scope_notes: string;
  rules_of_engagement: string;
};

export type MandaysInput = {
  asset_id: number;
  pentester_id: number;
  start_date: string;
  end_date: string;
  allocated_mandays: number;
  status?: "planned" | "in_progress" | "done";
};
