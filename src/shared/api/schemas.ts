// Kontrak API backend (vapt-management-backend, branch development).
// Sumber kebenaran: internal/model + internal/dto. Ubah di sini bila BE berubah.
import { z } from "zod";

export const ROLES = [
  "super_admin",
  "tech_lead",
  "project_manager",
  "pentester",
  "technical_writer",
] as const;
export type RoleName = (typeof ROLES)[number];

export const SEVERITIES = ["Critical", "High", "Medium", "Low", "Informational"] as const;
export type Severity = (typeof SEVERITIES)[number];

// Draft = template Tech Lead; diserahkan ke PM langsung masuk Scoping (VAPT mulai). 8 status berikutnya
// = tahap timeline VAPT (nama sama dengan trx_project_stages). Status "Planning" sudah dihapus di BE.
export const PROJECT_STATUSES = [
  "Draft",
  "Scoping",
  "Assessment",
  "Analysis",
  "Initial Report",
  "Remediasi",
  "Retesting",
  "Final Report Drafting",
  "Final Presentation",
  "Done",
] as const;
export type ProjectStatusName = (typeof PROJECT_STATUSES)[number];

// Terbuka, ditutup (sudah diperbaiki), atau ditutup dengan catatan (tidak diperbaiki, alasannya wajib ditulis di status_note).
export const FINDING_STATUSES = ["open", "closed", "closed_with_note"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

const roleSchema = z.object({
  role_id: z.number(),
  role_name: z.string(),
  /** Cakupan proyek role ini: "all", "own_pm", atau "assigned". */
  data_scope: z.string().optional().nullable(),
});

const profileSchema = z.object({
  user_id: z.number(),
  full_name: z.string(),
  phone_number: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
});

/** Hak satu role di satu menu (GET /roles/:id/permissions, dan disalin di login/me untuk role aktif). */
export const roleMenuPermissionSchema = z.object({
  menu_key: z.string(),
  menu_name: z.string(),
  /** Halaman menu tambahan Super Admin; menu bawaan tidak membawanya karena sidebar-nya sudah ada di sini. */
  menu_url: z.string().optional(),
  can_read: z.boolean(),
  can_create: z.boolean(),
  can_update: z.boolean(),
  can_delete: z.boolean(),
  can_approve: z.boolean(),
  can_print: z.boolean(),
});
export type RoleMenuPermission = z.infer<typeof roleMenuPermissionSchema>;

export const userSchema = z.object({
  sys_user_id: z.number(),
  username: z.string(),
  email: z.string(),
  role_id: z.number(),
  /** Di sesi: role yang sedang aktif. Di daftar user: role utama. */
  role: roleSchema.optional().nullable(),
  /** Semua role orang ini; kosong pada data yang hanya membawa role utama. */
  roles: z.array(roleSchema).optional().nullable(),
  default_role_id: z.number().optional().nullable(),
  profile: profileSchema.optional().nullable(),
  /** Hak role yang sedang aktif di tiap menu; diisi backend saat login, switch-role, dan /auth/me. */
  permissions: z.array(roleMenuPermissionSchema).optional().nullable(),
});
export type User = z.infer<typeof userSchema>;

export const statusSchema = z.object({ status_process_id: z.number(), status_name: z.string() });
export type ProjectStatus = z.infer<typeof statusSchema>;

export const assetSchema = z.object({
  assets_id: z.number(),
  asset_name: z.string(),
  asset_type: z.string(),
  attributes: z.record(z.string(), z.unknown()).optional().nullable(),
  mandays: z.number(),
  ip_address: z.string().optional().nullable(),
  domain: z.string().optional().nullable(),
  project_id: z.number(),
  pentest_id: z.number().optional().nullable(),
  pentester: userSchema.optional().nullable(),
});
export type Asset = z.infer<typeof assetSchema>;

export const projectSchema = z.object({
  project_id: z.number(),
  /** Ringkasan asset untuk daftar proyek; detail proyek memakai skema asset lengkap. */
  assets: z
    .array(
      z.object({
        assets_id: z.number(),
        asset_name: z.string(),
        asset_type: z.string(),
        // Hanya dikirim ke role yang boleh membaca asset.
        domain: z.string().optional().nullable(),
        ip_address: z.string().optional().nullable(),
        mandays: z.number().optional().nullable(),
        attributes: z.record(z.string(), z.unknown()).optional().nullable(),
        // Hanya bila juga boleh membaca jadwal; daftar kosong = belum ada yang ditugaskan.
        pentesters: z.array(z.string()).optional().nullable(),
      }),
    )
    .optional(),
  schedule_holidays: z.array(z.string()).optional().nullable(),
  s_id: z.number().optional().nullable(),
  project_name: z.string(),
  client_name: z.string(),
  /** Awalan kode finding (<kode proyek>-<severity>-<nomor>); kosong = "P<id proyek>". */
  project_code: z.string().optional().nullable(),
  total_mandays: z.number(),
  /** Jatah mandays dari Tech Lead; total mandays aset tidak boleh melebihinya. 0 = belum ditetapkan. */
  projected_mandays: z.number().optional().default(0),
  /** Ruang lingkup dan otorisasi (teks bebas). Kosong/hilang = belum diisi; tidak menahan perpindahan status. */
  scope_notes: z.string().optional(),
  rules_of_engagement: z.string().optional(),
  /** black_box | grey_box | white_box; hilang pada respons lama, dibaca sebagai Black Box. */
  test_method: z.string().optional(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  status_id: z.number().optional().nullable(),
  status: statusSchema.optional().nullable(),
  pm_id: z.number(),
  pm: userSchema.optional().nullable(),
  /** Waktu proyek dibuat (BE: projects.created_at). Dipakai untuk urutan "proyek baru". */
  created_at: z.string().optional().nullable(),
  updated_at: z.string().optional().nullable(),
});
export type Project = z.infer<typeof projectSchema>;

export const resourceSchema = z.object({
  resource_id: z.number(),
  user_id: z.number(),
  user: z
    .object({
      user_id: z.number(),
      full_name: z.string(),
      sys_user_id: z.number().optional().nullable(),
      sys_user: userSchema.optional().nullable(),
    })
    .optional()
    .nullable(),
});
export type Resource = z.infer<typeof resourceSchema>;

export const mandaysSchema = z.object({
  mandays_id: z.number(),
  asset_id: z.number(),
  pentester_id: z.number(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  allocated_mandays: z.number(),
  asset: assetSchema.optional().nullable(),
  pentester: userSchema.optional().nullable(),
});
export type Mandays = z.infer<typeof mandaysSchema>;

export const projectStageSchema = z.object({
  stage_id: z.number(),
  project_id: z.number(),
  sort_order: z.number(),
  stage_name: z.string(),
  owner: z.string(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
});
export type ProjectStage = z.infer<typeof projectStageSchema>;

export const projectDetailSchema = projectSchema.extend({
  assets: z.array(assetSchema).default([]),
  resources: z.array(resourceSchema).default([]),
  mandays: z.array(mandaysSchema).default([]),
  stages: z.array(projectStageSchema).default([]),
});
export type ProjectDetail = z.infer<typeof projectDetailSchema>;

/** Penjelasan satu metrik CVSS dari BE (bahasa Indonesia), untuk tabel di detail temuan. */
export const cvssMetricSchema = z.object({ name: z.string(), value: z.string(), description: z.string() });
export type CvssMetric = z.infer<typeof cvssMetricSchema>;

/** Satu CVE di daftar tim; datanya disalin dari NVD saat ditambahkan. */
export const cveSchema = z.object({
  id: z.number(),
  cve_id: z.string(),
  description: z.string().optional().nullable(),
  severity: z.string().optional().nullable(),
  cvss_version: z.string().optional().nullable(),
  cvss_score: z.number().optional().nullable(),
  cvss_vector: z.string().optional().nullable(),
  published_at: z.string().optional().nullable(),
  cwes: z.array(z.number()).optional().default([]),
  /** Tipe asset tempat CVE ini ditawarkan; kosong berarti semua tipe. */
  asset_types: z.array(z.string()).optional().default([]),
});
export type Cve = z.infer<typeof cveSchema>;

export const catalogSchema = z.object({
  vulna_id: z.number(),
  title: z.string(),
  description: z.string().optional().nullable(),
  severity: z.string(),
  cvss_score: z.number().optional().nullable(),
  /** Terisi bersama `cvss_vector`; skor katalog tetap di `cvss_score` (hitungan dari vector, atau skor manual). */
  cvss_version: z.string().optional().nullable(),
  cvss_vector: z.string().optional().nullable(),
  /** Hitungan BE dari skor dan vektor, tidak disimpan. */
  cvss_rating: z.string().optional().nullable(),
  cvss_metrics: z.array(cvssMetricSchema).optional().nullable(),
  /** CVE yang dibahas entri ini, bila ada. */
  cve_id: z.string().optional().nullable(),
  /** Sumber NVD tempat CVSS disalin ("nvd@nist.gov", email CNA, atau UUID); kosong berarti isian manual. */
  cvss_source: z.string().optional().nullable(),
  nvd_fetched_at: z.string().optional().nullable(),
  /** Tipe asset yang berlaku untuk entri; kosong berarti semua tipe. */
  asset_types: z.array(z.string()).optional().nullable(),
  remediation_recommendation: z.string().optional().nullable(),
  /** Disalin ke kolom temuan yang sama saat category dipilih. */
  impact: z.string().optional().nullable(),
  references: z.string().optional().nullable(),
  cwe: z.string().optional().nullable(),
  status: z.enum(["approved", "pending", "rejected"]).optional().default("approved"),
  created_by: z.number().optional().nullable(),
  reviewed_by: z.number().optional().nullable(),
  cves: z.array(cveSchema).optional().nullable(),
  creator: userSchema.optional().nullable(),
  reviewer: userSchema.optional().nullable(),
});
export type CatalogVulna = z.infer<typeof catalogSchema>;

/** Satu penilaian CVSS yang tersedia di NVD untuk sebuah CVE. */
export const nvdOptionSchema = z.object({
  version: z.string(),
  vector: z.string(),
  score: z.number(),
  severity: z.string(),
  source: z.string(),
  type: z.string(),
});
export type NvdOption = z.infer<typeof nvdOptionSchema>;

export const nvdResultSchema = z.object({
  cve_id: z.string(),
  description: z.string(),
  cwes: z.array(z.string()),
  /** Sudah diurutkan BE: v4.0, v3.1, lalu v3.0; di tiap versi NVD lebih dulu. */
  options: z.array(nvdOptionSchema),
  fetched_at: z.string(),
  from_cache: z.boolean(),
  /** NVD tidak bisa ditanya, yang dikirim salinan lama. */
  stale: z.boolean(),
});
export type NvdResult = z.infer<typeof nvdResultSchema>;

export const cweStatusSchema = z.object({ enabled: z.boolean() });

/** Teks satu kelemahan CWE yang sudah disiapkan BE untuk kolom katalog. */
export const cweResultSchema = z.object({
  cwe: z.string(),
  title: z.string(),
  description: z.string(),
  impact: z.string(),
  recommendation: z.string(),
  references: z.string(),
  fetched_at: z.string(),
  from_cache: z.boolean(),
  /** MITRE tidak bisa ditanya, yang dikirim salinan lama. */
  stale: z.boolean(),
});
export type CweResult = z.infer<typeof cweResultSchema>;

/** Hasil impor CSV katalog: nasib tiap baris, dan jumlah yang tersimpan bila bukan pratinjau. */
export const catalogImportSchema = z.object({
  dry_run: z.boolean(),
  new: z.number(),
  duplicate: z.number(),
  invalid: z.number(),
  imported: z.number(),
  rows: z.array(
    z.object({
      row: z.number(),
      title: z.string(),
      severity: z.string(),
      asset_types: z.array(z.string()),
      cwe: z.string(),
      result: z.enum(["new", "duplicate", "invalid"]),
      reason: z.string().optional(),
      warnings: z.array(z.string()),
    }),
  ),
});
export type CatalogImport = z.infer<typeof catalogImportSchema>;

export const nvdStatusSchema = z.object({ enabled: z.boolean() });

export const evidenceSchema = z.object({
  evidence_id: z.number(),
  file_name: z.string(),
  s3_bucket: z.string(),
  s3_key: z.string(),
  s3_url: z.string().optional().nullable(),
  /** sys_user_id pengunggah; dipakai untuk menentukan foto mana yang boleh dihapus pentester. */
  uploaded_by: z.number().optional().nullable(),
  /** Keterangan di bawah foto di report; kosong = nama filenya. */
  caption: z.string().optional(),
});
export type Evidence = z.infer<typeof evidenceSchema>;

export const findingSchema = z.object({
  vulna_id: z.number(),
  app_name: z.string().optional().nullable(),
  ip_domain: z.string().optional().nullable(),
  platform: z.string().optional().nullable(),
  object_source: z.string().optional().nullable(),
  tools: z.string().optional().nullable(),
  owasp_mobile_2024: z.string().optional().nullable(),
  /** OWASP Top 10 temuan web ("A01:2025") atau API ("API1:2023"). */
  owasp_category: z.string().optional().nullable(),
  cves: z.array(cveSchema).optional().nullable(),
  device_name: z.string().optional().nullable(),
  ip_address: z.string().optional().nullable(),
  test_scenario: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  impact: z.string().optional().nullable(),
  recommendation: z.string().optional().nullable(),
  references: z.string().optional().nullable(),
  cwe: z.string().optional().nullable(),
  pentester_note: z.string().optional().nullable(),
  /** Kode finding otomatis dari BE (<kode proyek>-<severity>-<nomor>, mis. SKD-H-001), terpisah dari judul. */
  finding_code: z.string().optional().default(""),
  custom_title: z.string(),
  severity: z.string(),
  /** Teks CVSS lama ("8.1 — CVSS:3.1/..."), masih diisi BE; sumber kebenaran sekarang field terstruktur di bawahnya. */
  cvss_score: z.union([z.string(), z.number().transform(String)]).optional().nullable(),
  cvss_version: z.string().optional().nullable(),
  cvss_vector: z.string().optional().nullable(),
  cvss_base_score: z.number().optional().nullable(),
  /** Hitungan BE (None, Low, Medium, High, Critical) dan penjelasan tiap metrik, tidak disimpan. */
  cvss_rating: z.string().optional().nullable(),
  cvss_metrics: z.array(cvssMetricSchema).optional().nullable(),
  endpoint: z.string().optional().nullable(),
  status: z.string(),
  status_note: z.string().optional().default(""),
  pentester_id: z.number(),
  project_id: z.number(),
  asset_id: z.number(),
  catalog_vulna_id: z.number().optional().nullable(),
  /** Entri katalog yang terpasang; dipakai menampilkan category yang tidak ada di daftar pilihan. */
  catalog_vulna: z.object({ vulna_id: z.number(), title: z.string(), severity: z.string() }).optional().nullable(),
  asset: assetSchema.optional().nullable(),
  pentester: userSchema.optional().nullable(),
  evidences: z.array(evidenceSchema).optional().nullable(),
  /** Dikirim balik saat menyimpan dari editor report supaya perubahan orang lain tidak tertimpa. */
  updated_at: z.string().optional().nullable(),
});
export type Finding = z.infer<typeof findingSchema>;

export const statusLogSchema = z.object({
  status_process_log_id: z.number(),
  status_name: z.string(),
  status_create_at: z.string(),
});

export const loginResultSchema = z.object({
  access_token: z.string(),
  expires_at: z.string(),
  user: userSchema,
});
export type LoginResult = z.infer<typeof loginResultSchema>;

export const reportSchema = z.object({
  generated_at: z.string(),
  project: projectSchema,
  assets: z.array(assetSchema),
  summary: z.object({
    total_findings: z.number(),
    by_severity: z.record(z.string(), z.number()).nullable().optional(),
    by_status: z.record(z.string(), z.number()).nullable().optional(),
  }),
  findings: z.array(findingSchema),
});
export type ProjectReport = z.infer<typeof reportSchema>;

export const REPORT_TYPES = ["Initial Report", "Final Report"] as const;

/** Isian form report: tertulis di sampul, riwayat dokumen, dan lembar pengesahan. */
export const reportFormSchema = z.object({
  form: z.object({
    report_type: z.enum(REPORT_TYPES),
    version: z.string(),
    report_date: z.string(),
    writer_name: z.string(),
    consultants: z.array(z.string()),
    pm_name: z.string(),
    /** Baris tabel di Halaman Pengendalian Dokumen. */
    history: z.array(z.object({ date: z.string(), version: z.string(), description: z.string() })),
    include_screenshots: z.boolean(),
    include_closed: z.boolean(),
    watermark: z.boolean(),
    /** Naik tiap kali form disimpan; dikirim balik supaya perubahan orang lain tidak tertimpa. */
    revision: z.number(),
  }),
  project: z.object({ project_id: z.number(), project_name: z.string(), client_name: z.string() }),
  assets: z.array(z.object({ assets_id: z.number(), asset_name: z.string(), asset_type: z.string() })),
});
export type ReportFormData = z.infer<typeof reportFormSchema>;
export type ReportForm = ReportFormData["form"];
export type ReportAsset = ReportFormData["assets"][number];

export const PART_STATUSES = ["in_progress", "ready_for_review", "needs_improvement", "finished"] as const;
export type PartStatus = (typeof PART_STATUSES)[number];

/** Satu bagian report: "details", salah satu teks template, atau "finding:<id>". */
export const reportPartSchema = z.object({
  part: z.string(),
  status: z.enum(PART_STATUSES),
  /** Kosong (null) untuk details dan temuan: isinya punya alamat sendiri. */
  text: z.string().nullable(),
  template_text: z.string().nullable(),
  revision: z.number(),
});
export type ReportPart = z.infer<typeof reportPartSchema>;

const reportCommentTextSchema = z.object({
  comment_id: z.number(),
  text: z.string(),
  author_id: z.number(),
  author_name: z.string(),
  /** Role yang dipakai penulisnya saat berkomentar. */
  author_role: z.string(),
  created_at: z.string(),
});
export type ReportCommentText = z.infer<typeof reportCommentTextSchema>;

/** Komentar pada satu bagian report beserta balasannya. */
export const reportCommentSchema = reportCommentTextSchema.extend({
  part: z.string(),
  resolved_at: z.string().nullable(),
  resolved_by: z.string(),
  /** Pembaca ini boleh menyelesaikan atau membukanya lagi. */
  can_resolve: z.boolean(),
  replies: z.array(reportCommentTextSchema),
});
export type ReportComment = z.infer<typeof reportCommentSchema>;

/* ---------- Hari libur dan kalender tim ---------- */

/** Penugasan (trx_mandays) yang jatuh di hari libur. */
export const scheduleConflictSchema = z.object({
  mandays_id: z.number(),
  project_id: z.number(),
  project_name: z.string(),
  asset_name: z.string(),
  start_date: z.string(),
  end_date: z.string(),
});
export type ScheduleConflict = z.infer<typeof scheduleConflictSchema>;

export const holidaySchema = z.object({ holiday_id: z.number(), date: z.string(), name: z.string() });
export type Holiday = z.infer<typeof holidaySchema>;

export const holidayCreatedSchema = holidaySchema.extend({ conflicts: z.array(scheduleConflictSchema).default([]) });
export type HolidayCreated = z.infer<typeof holidayCreatedSchema>;

/** Cuti seseorang. `reason` kosong bila yang melihat bukan pemiliknya dan bukan yang mengelola cuti semua orang. */
export const leaveSchema = z.object({
  leave_id: z.number(),
  sys_user_id: z.number(),
  name: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  workdays: z.number(),
  reason: z.string().default(""),
});
export type Leave = z.infer<typeof leaveSchema>;

export const leaveCreatedSchema = leaveSchema.extend({ conflicts: z.array(scheduleConflictSchema).default([]) });
export type LeaveCreated = z.infer<typeof leaveCreatedSchema>;

/** Cuti di baris seorang pentester di kalender. */
export const calendarLeaveSchema = z.object({
  leave_id: z.number(),
  start_date: z.string(),
  end_date: z.string(),
  reason: z.string().default(""),
});
export type CalendarLeave = z.infer<typeof calendarLeaveSchema>;

export const SCHEDULE_WARNINGS = ["other_project", "exceeds_workdays"] as const;
export type ScheduleWarningCode = (typeof SCHEDULE_WARNINGS)[number];

/** Peringatan bentrok jadwal. Tidak pernah menolak simpan. */
export const scheduleWarningSchema = z.object({
  code: z.string(),
  dates: z.array(z.string()).optional().nullable(),
  /** 0/kosong bila proyeknya tidak boleh dilihat (PM proyek lain). */
  project_id: z.number().optional().nullable(),
  project_name: z.string().optional().nullable(),
  message: z.string().optional().nullable(),
});
export type ScheduleWarning = z.infer<typeof scheduleWarningSchema>;

export const scheduleCheckSchema = z.object({ workdays: z.number(), warnings: z.array(scheduleWarningSchema) });
export type ScheduleCheck = z.infer<typeof scheduleCheckSchema>;

export const calendarBookingSchema = z.object({
  mandays_id: z.number(),
  project_id: z.number(),
  project_name: z.string(),
  project_code: z.string(),
  asset_name: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  allocated_mandays: z.number(),
  /** true: proyek PM lain, nama disembunyikan. */
  masked: z.boolean(),
  warnings: z.array(z.string()),
});
export type CalendarBooking = z.infer<typeof calendarBookingSchema>;

export const calendarPersonSchema = z.object({
  sys_user_id: z.number(),
  name: z.string(),
  workdays: z.number(),
  bookings: z.array(calendarBookingSchema),
  /** Server lama belum mengirim cuti; dianggap kosong. */
  leaves: z.array(calendarLeaveSchema).optional(),
});
export type CalendarPerson = z.infer<typeof calendarPersonSchema>;

export const calendarSchema = z.object({
  from: z.string(),
  to: z.string(),
  holidays: z.array(holidaySchema),
  people: z.array(calendarPersonSchema),
});
export type TeamCalendar = z.infer<typeof calendarSchema>;

/** GET /dashboard/exposure: temuan open per severity dari proyek Assessment sampai Done. */
export const exposureSchema = z.object({
  total: z.number(),
  by_severity: z.record(z.string(), z.number()),
  projects: z.array(
    z.object({
      project_id: z.number(),
      project_name: z.string(),
      client_name: z.string(),
      critical: z.number(),
      high: z.number(),
      medium: z.number(),
      low: z.number(),
      informational: z.number(),
      open: z.number(),
      closed: z.number().default(0),
    }),
  ),
});
export type Exposure = z.infer<typeof exposureSchema>;

/** Pembungkus respons BE: { success, message, data, meta, errors }. */
export function envelope<T extends z.ZodType>(data: T) {
  return z.object({
    success: z.boolean(),
    message: z.string(),
    data: data.optional().nullable(),
    meta: z.object({ page: z.number(), limit: z.number(), total: z.number() }).optional(),
    errors: z.unknown().optional(),
  });
}

/** Satu baris pustaka CWE. */
export const cweItemSchema = z.object({
  cwe_id: z.number(),
  name: z.string(),
  abstraction: z.string().optional().default(""),
  mapping: z.string().optional().default(""),
  cve_count: z.number().optional().default(0),
  catalog_count: z.number().optional().default(0),
});
export type CweItem = z.infer<typeof cweItemSchema>;

export const cweDetailSchema = cweItemSchema.extend({
  description: z.string().optional().default(""),
  impact: z.string().optional().default(""),
  recommendation: z.string().optional().default(""),
  cves: z.array(cveSchema),
  catalog: z.array(z.object({ vulna_id: z.number(), title: z.string(), severity: z.string() })),
});
export type CweDetail = z.infer<typeof cweDetailSchema>;

/** GET /cves/:id/guidance: draf teks temuan dari NVD dan record CVE vendor. */
export const cveGuidanceSchema = z.object({
  cve_id: z.string(),
  cvss_score: z.number().nullish(),
  description: z.string().default(""),
  impact: z.string().default(""),
  recommendation: z.string().default(""),
  references: z.array(z.string()).default([]),
});
export type CveGuidance = z.infer<typeof cveGuidanceSchema>;

export const cweSyncSchema = z.object({
  enabled: z.boolean(),
  running: z.boolean(),
  count: z.number(),
  version: z.string().optional().default(""),
  synced_at: z.string().optional().nullable(),
  error: z.string().optional().default(""),
});
export type CweSync = z.infer<typeof cweSyncSchema>;
