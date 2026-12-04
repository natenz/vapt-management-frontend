import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Building2,
  Eye,
  EyeOff,
  Mail,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router";
import { z } from "zod";
import { useSession } from "@/entities/session";
import {
  createUser,
  deleteUser,
  listRoles,
  listUsers,
  RoleBadge,
  updateUser,
  type RoleDetail,
  type User,
} from "@/entities/user";
import { ROLE_LABEL, isRole } from "@/shared/config/roles";
import { Alert } from "@/shared/ui/alert";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Field, FieldGroup, Input } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { notify } from "@/shared/ui/toast";
import {
  EMPTY_USER_FILTERS,
  PAGE_SIZE_OPTIONS,
  applyUserFilters,
  getRoleOptions,
  hasAnyFilter,
  parsePageSize,
  parseUserFilters,
  writePageSize,
  writeUserFilters,
  type UserFilters,
} from "../model/user-filters";
import { UsersFilterBar } from "./users-filter-bar";

const DEFAULT_ROLES: RoleDetail[] = [
  { role_id: 1, role_name: "super_admin", description: "Can manage everything in the system, including users" },
  { role_id: 2, role_name: "tech_lead", description: "Creates project templates, sets mandays limits, and approves catalog entries" },
  { role_id: 3, role_name: "project_manager", description: "Fills in assets and schedules, then follows the project until the client finishes fixing" },
  { role_id: 4, role_name: "pentester", description: "Records security findings and retests them after fixes" },
  { role_id: 5, role_name: "technical_writer", description: "Polishes finding text and builds reports" },
];

const createUserSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(255, "Full name can be at most 255 characters"),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(100, "Username can be at most 100 characters")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may only contain letters, numbers, dots, hyphens, or underscores"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Invalid email format")
    .max(255, "Email can be at most 255 characters"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password can be at most 72 characters"),
  role_id: z.number().min(1, "Choose a user role"),
  phone_number: z.string().trim().max(30, "Phone number can be at most 30 characters").optional(),
  department: z.string().trim().max(100, "Department can be at most 100 characters").optional(),
});
type CreateUserFormValues = z.infer<typeof createUserSchema>;

const updateUserSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(255, "Full name can be at most 255 characters"),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(100, "Username can be at most 100 characters")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may only contain letters, numbers, dots, hyphens, or underscores"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Invalid email format")
    .max(255, "Email can be at most 255 characters"),
  password: z
    .string()
    .max(72, "Password can be at most 72 characters")
    .optional()
    .refine((val) => !val || val.length >= 8, {
      message: "The new password must be at least 8 characters if set",
    }),
  role_id: z.number().min(1, "Choose a user role"),
  phone_number: z.string().trim().max(30, "Phone number can be at most 30 characters").optional(),
  department: z.string().trim().max(100, "Department can be at most 100 characters").optional(),
});
type UpdateUserFormValues = z.infer<typeof updateUserSchema>;

export function UsersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseUserFilters(searchParams), [searchParams]);
  const pageSize = parsePageSize(searchParams);

  const setFilters = (next: UserFilters) =>
    setSearchParams((prev) => writeUserFilters(next, prev), { replace: true });
  const setPageSize = (next: number) =>
    setSearchParams((prev) => writePageSize(next, prev), { replace: true });

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  const queryClient = useQueryClient();
  const currentSysUserId = useSession((s) => s.user?.sys_user_id);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(),
  });

  const rolesQuery = useQuery({
    queryKey: ["roles"],
    queryFn: listRoles,
  });

  const rolesList: RoleDetail[] = useMemo(() => {
    if (rolesQuery.data && rolesQuery.data.length > 0) {
      return rolesQuery.data;
    }
    return DEFAULT_ROLES;
  }, [rolesQuery.data]);

  // Form Tambah Pengguna
  const {
    register: registerCreate,
    handleSubmit: handleSubmitCreate,
    reset: resetCreate,
    formState: { errors: createErrors },
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      full_name: "",
      username: "",
      email: "",
      password: "",
      role_id: 4, // Default ke Pentester
      phone_number: "",
      department: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateUserFormValues) =>
      createUser({
        full_name: values.full_name,
        username: values.username,
        email: values.email,
        password: values.password,
        role_id: values.role_id,
        phone_number: values.phone_number || undefined,
        department: values.department || undefined,
      }),
    onSuccess: (newUser) => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      notify.success("New user added", {
        description: `Account @${newUser.username} was created and can be used to sign in.`,
      });
      resetCreate();
      setCreateOpen(false);
      setShowCreatePassword(false);
    },
  });

  // Form Ubah Pengguna
  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    formState: { errors: editErrors },
  } = useForm<UpdateUserFormValues>({
    resolver: zodResolver(updateUserSchema),
  });

  useEffect(() => {
    if (editUser) {
      resetEdit({
        full_name: editUser.profile?.full_name ?? editUser.username,
        username: editUser.username,
        email: editUser.email,
        password: "",
        role_id: editUser.role?.role_id ?? editUser.role_id ?? 1,
        phone_number: editUser.profile?.phone_number ?? "",
        department: editUser.profile?.department ?? "",
      });
      setShowEditPassword(false);
    }
  }, [editUser, resetEdit]);

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: UpdateUserFormValues }) =>
      updateUser(id, {
        full_name: values.full_name,
        username: values.username,
        email: values.email,
        role_id: values.role_id,
        phone_number: values.phone_number || undefined,
        department: values.department || undefined,
        password: values.password ? values.password : undefined,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      notify.success("User data updated", {
        description: `Changes to account @${updated.username} were saved.`,
      });
      setEditUser(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteUser(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      notify.success("User deleted", {
        description: "The account and its profile were deleted.",
      });
      setDeleteUserTarget(null);
    },
  });

  const allUsers = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const filteredUsers = useMemo(
    () => applyUserFilters(allUsers, filters),
    [allUsers, filters],
  );
  const roleOptions = useMemo(() => getRoleOptions(allUsers), [allUsers]);
  const isFiltered = hasAnyFilter(filters);

  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        id: "name",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <UserIcon className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>User</span>
          </span>
        ),
        accessorFn: (u) => u.profile?.full_name ?? u.username,
        cell: ({ row }) => {
          const u = row.original;
          const fullName = u.profile?.full_name ?? u.username;
          const initials = fullName
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase())
            .join("");

          return (
            <div className="flex items-center gap-3">
              <Avatar size="sm" className="shrink-0">
                <AvatarFallback>{initials || "US"}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col min-w-0">
                <span className="truncate text-title-sm font-normal text-ink">{fullName}</span>
                <span className="truncate text-caption text-ink-muted">@{u.username}</span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "email",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Mail className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Email</span>
          </span>
        ),
        cell: ({ row }) => <span className="text-body-sm text-ink-secondary">{row.original.email}</span>,
      },
      {
        id: "role",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <ShieldCheck className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Role</span>
          </span>
        ),
        accessorFn: (u) => u.role?.role_name ?? "-",
        cell: ({ row }) => <RoleBadge role={row.original.role?.role_name} />,
      },
      {
        id: "dept",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Building2 className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Department</span>
          </span>
        ),
        accessorFn: (u) => u.profile?.department ?? "-",
        cell: ({ row }) => (
          <span className="text-body-sm text-ink-secondary">{row.original.profile?.department || "-"}</span>
        ),
      },
      {
        id: "phone",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <Phone className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Phone</span>
          </span>
        ),
        accessorFn: (u) => u.profile?.phone_number ?? "-",
        cell: ({ row }) => (
          <span className="text-body-sm text-ink-secondary">{row.original.profile?.phone_number || "-"}</span>
        ),
      },
      {
        id: "actions",
        header: () => (
          <span className="inline-flex items-center gap-1.5 font-normal normal-case">
            <SlidersHorizontal className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Actions</span>
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => {
          const u = row.original;
          const isSelf = u.sys_user_id === currentSysUserId;

          return (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="quiet"
                className="h-8 px-2 text-ink-secondary hover:text-ink"
                title="Edit user data"
                aria-label={`Edit ${u.username}`}
                onClick={() => setEditUser(u)}
              >
                <Pencil className="size-3.5" aria-hidden />
                <span className="sr-only sm:not-sr-only sm:text-caption">Edit</span>
              </Button>
              <Button
                type="button"
                variant="quiet"
                className="h-8 px-2 text-error hover:bg-error-bg"
                title={isSelf ? "You cannot delete your own account" : "Delete user"}
                aria-label={`Delete ${u.username}`}
                disabled={isSelf || deleteMutation.isPending}
                onClick={() => setDeleteUserTarget(u)}
              >
                <Trash2 className="size-3.5" aria-hidden />
                <span className="sr-only sm:not-sr-only sm:text-caption">Delete</span>
              </Button>
            </div>
          );
        },
      },
    ],
    [currentSysUserId, deleteMutation.isPending],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Manage Users"
        description="Manage accounts and user roles of VAPT Command Center."
        action={
          <Button variant="solid" leadingIcon={<Plus />} onClick={() => setCreateOpen(true)}>
            Add User
          </Button>
        }
      />

      {usersQuery.error ? (
        <Alert tone="error" title="Could not load users">
          {usersQuery.error.message}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-4">
        <UsersFilterBar
          filters={filters}
          onChange={setFilters}
          roleOptions={roleOptions}
          resultCount={filteredUsers.length}
          totalCount={allUsers.length}
        />

        <DataTable
          columns={columns}
          data={filteredUsers}
          noun="users"
          caption="VAPT system user accounts"
          isLoading={usersQuery.isLoading}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={setPageSize}
          getRowId={(u) => String(u.sys_user_id)}
          onRowClick={(u) => setEditUser(u)}
          getRowAriaLabel={(u) => `Edit data ${u.username}`}
          emptyState={
            isFiltered ? (
              <EmptyState
                icon={<Users />}
                title="No matching users"
                description="Try another keyword or fewer filters."
                action={
                  <Button variant="quiet" onClick={() => setFilters(EMPTY_USER_FILTERS)}>
                    Reset filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<Users />}
                title="No users yet"
                description="Created users appear here."
              />
            )
          }
        />
      </div>

      {/* Modal Tambah User */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-brand">
                <UserPlus className="size-4" aria-hidden />
              </div>
              <DialogTitle>Add New User</DialogTitle>
            </div>
            <DialogDescription>
              Login credentials and the user profile are created together.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={handleSubmitCreate((v) => createMutation.mutate(v))}
            className="mt-4 flex flex-col gap-4"
          >
            {createMutation.error ? (
              <Alert tone="error" title="Could not add the user" compact>
                {createMutation.error.message}
              </Alert>
            ) : null}

            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name" error={createErrors.full_name?.message}>
                  {(f) => (
                    <Input
                      placeholder="New Pentester"
                      autoFocus
                      {...f}
                      {...registerCreate("full_name")}
                    />
                  )}
                </Field>
                <Field label="Username" error={createErrors.username?.message}>
                  {(f) => (
                    <Input
                      placeholder="new.pentester"
                      {...f}
                      {...registerCreate("username")}
                    />
                  )}
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Email" error={createErrors.email?.message}>
                  {(f) => (
                    <Input
                      type="email"
                      placeholder="new.pentester@vapt.local"
                      {...f}
                      {...registerCreate("email")}
                    />
                  )}
                </Field>

                <Field label="Password" error={createErrors.password?.message}>
                  {(f) => (
                    <div className="relative">
                      <Input
                        type={showCreatePassword ? "text" : "password"}
                        placeholder="At least 8 characters"
                        className="pr-10"
                        {...f}
                        {...registerCreate("password")}
                      />
                      <button
                        type="button"
                        aria-label={showCreatePassword ? "Hide password" : "Show password"}
                        onClick={() => setShowCreatePassword((v) => !v)}
                        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-sm p-1 text-ink-muted hover:text-ink focus-ring"
                      >
                        {showCreatePassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  )}
                </Field>
              </div>

              <Field label="User Role" error={createErrors.role_id?.message}>
                {(f) => (
                  <select
                    className="h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring"
                    {...f}
                    {...registerCreate("role_id", { valueAsNumber: true })}
                  >
                    {rolesList.map((r) => (
                      <option key={r.role_id} value={r.role_id}>
                        {isRole(r.role_name) ? ROLE_LABEL[r.role_name] : r.role_name}
                        {r.description ? ` — ${r.description}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Department / Division (Optional)" error={createErrors.department?.message}>
                  {(f) => (
                    <Input
                      placeholder="Offensive Security"
                      {...f}
                      {...registerCreate("department")}
                    />
                  )}
                </Field>
                <Field label="Phone Number (Optional)" error={createErrors.phone_number?.message}>
                  {(f) => (
                    <Input
                      placeholder="081234567890"
                      {...f}
                      {...registerCreate("phone_number")}
                    />
                  )}
                </Field>
              </div>
            </FieldGroup>

            <DialogFooter>
              <Button type="button" variant="quiet" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="solid" loading={createMutation.isPending}>
                Save User
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Ubah User */}
      <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              Update the profile or role of user @{editUser?.username}.
            </DialogDescription>
          </DialogHeader>

          {editUser ? (
            <form
              noValidate
              onSubmit={handleSubmitEdit((values) =>
                updateMutation.mutate({ id: editUser.sys_user_id, values }),
              )}
              className="mt-4 flex flex-col gap-4"
            >
              {updateMutation.error ? (
                <Alert tone="error" title="Could not update the user" compact>
                  {updateMutation.error.message}
                </Alert>
              ) : null}

              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full Name" error={editErrors.full_name?.message}>
                    {(f) => <Input {...f} {...registerEdit("full_name")} />}
                  </Field>
                  <Field label="Username" error={editErrors.username?.message}>
                    {(f) => <Input {...f} {...registerEdit("username")} />}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Email" error={editErrors.email?.message}>
                    {(f) => <Input type="email" {...f} {...registerEdit("email")} />}
                  </Field>

                  <Field
                    label="New Password"
                    labelMeta={<span className="text-caption text-ink-muted">(Optional)</span>}
                    error={editErrors.password?.message}
                  >
                    {(f) => (
                      <div className="relative">
                        <Input
                          type={showEditPassword ? "text" : "password"}
                          placeholder="Leave empty to keep it"
                          className="pr-10"
                          {...f}
                          {...registerEdit("password")}
                        />
                        <button
                          type="button"
                          aria-label={showEditPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowEditPassword((v) => !v)}
                          className="absolute top-1/2 right-3 -translate-y-1/2 rounded-sm p-1 text-ink-muted hover:text-ink focus-ring"
                        >
                          {showEditPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </div>
                    )}
                  </Field>
                </div>

                <Field label="User Role" error={editErrors.role_id?.message}>
                  {(f) => (
                    <select
                      className="h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-input text-ink focus-ring"
                      {...f}
                      {...registerEdit("role_id", { valueAsNumber: true })}
                    >
                      {rolesList.map((r) => (
                        <option key={r.role_id} value={r.role_id}>
                          {isRole(r.role_name) ? ROLE_LABEL[r.role_name] : r.role_name}
                          {r.description ? ` — ${r.description}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Department / Division" error={editErrors.department?.message}>
                    {(f) => <Input placeholder="Department" {...f} {...registerEdit("department")} />}
                  </Field>
                  <Field label="Phone Number" error={editErrors.phone_number?.message}>
                    {(f) => <Input placeholder="Phone Number" {...f} {...registerEdit("phone_number")} />}
                  </Field>
                </div>
              </FieldGroup>

              <DialogFooter>
                <Button type="button" variant="quiet" onClick={() => setEditUser(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="solid" loading={updateMutation.isPending}>
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus User */}
      <Dialog open={!!deleteUserTarget} onOpenChange={(open) => !open && setDeleteUserTarget(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete User</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete the account{" "}
              <strong className="text-ink">
                {deleteUserTarget?.profile?.full_name ?? deleteUserTarget?.username}
              </strong>{" "}
              (@{deleteUserTarget?.username})?
            </DialogDescription>
          </DialogHeader>

          {deleteMutation.error ? (
            <Alert tone="error" title="Could not delete the user" compact>
              {deleteMutation.error.message}
            </Alert>
          ) : null}

          <p className="mt-2 text-body-sm text-ink-secondary">
            This cannot be undone. Users with history in projects or findings cannot be deleted, to keep the audit trail.
          </p>

          <DialogFooter>
            <Button
              type="button"
              variant="quiet"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteUserTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="solid"
              loading={deleteMutation.isPending}
              onClick={() => {
                if (deleteUserTarget) {
                  deleteMutation.mutate(deleteUserTarget.sys_user_id);
                }
              }}
            >
              Yes, Delete User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function RolesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Role Permissions"
        description="Roles and what each may do. Access rules are enforced on the server."
      />
      {error ? <Alert tone="error" title="Could not load roles">{error.message}</Alert> : null}
      {isLoading ? (
        <Skeleton className="h-40" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {(data ?? []).map((r) => (
            <li key={r.role_id} className="flex flex-col gap-1 rounded-md border border-border bg-surface p-4">
              <span className="text-title-sm text-ink">{isRole(r.role_name) ? ROLE_LABEL[r.role_name] : r.role_name}</span>
              <span className="text-body-sm text-ink-muted">{r.description || "No description"}</span>
              <span className="text-caption text-ink-muted">{r.permissions || "empty permissions"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
