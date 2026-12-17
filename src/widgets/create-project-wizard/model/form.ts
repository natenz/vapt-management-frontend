import { z } from "zod";

export const projectFormSchema = z
  .object({
    project_name: z.string().trim().min(1, "Project name is required"),
    client_name: z.string().trim().min(1, "Client name is required"),
    project_code: z.string().trim().regex(/^[A-Za-z0-9]{0,10}$/, "Letters and numbers only, at most 10 characters"),
    start_date: z.string().min(1, "Start date is required"),
    end_date: z.string().min(1, "End date is required"),
    pm_id: z.string().min(1, "Choose a Project Manager"),
    resource_user_ids: z.array(z.number()).min(1, "Choose at least one team member"),
    projected_mandays: z
      .string()
      .trim()
      .refine((v) => v === "" || (Number(v) > 0 && Math.abs(Number(v) * 100 - Math.round(Number(v) * 100)) < 1e-6), "Enter a number above 0 (at most 2 decimals), or leave empty"),
    test_method: z.enum(["black_box", "grey_box", "white_box"]),
    scope_notes: z.string().max(5000, "At most 5000 characters"),
    rules_of_engagement: z.string().max(5000, "At most 5000 characters"),
  })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, {
    path: ["end_date"],
    message: "The end date must be after the start date",
    // Tetap diperiksa walau langkah lain belum diisi, supaya kesalahan tanggal muncul di langkah 1.
    when: () => true,
  });

export type ProjectFormValues = z.input<typeof projectFormSchema>;

export const STEPS: readonly { title: string; fields: (keyof ProjectFormValues)[] }[] = [
  { title: "Project information", fields: ["project_name", "client_name", "project_code", "start_date", "end_date", "projected_mandays", "pm_id"] },
  { title: "Scope & authorization", fields: ["test_method", "scope_notes", "rules_of_engagement"] },
  { title: "Team members", fields: ["resource_user_ids"] },
];
