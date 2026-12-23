import { describe, expect, it } from "vitest";
import { BUILT_IN_ROLES, permissionsFor } from "@/shared/testing/default-access";
import { menuHasAction } from "./menu-actions";

const ACTIONS = ["can_read", "can_create", "can_update", "can_delete", "can_approve", "can_print"] as const;
const actionsOf = (menu: string) => ACTIONS.filter((a) => menuHasAction(menu, a)).map((a) => a.slice(4));

describe("menuHasAction: aksi yang benar-benar dicek BE di tiap menu", () => {
  it.each([
    ["dashboard", ["read"]],
    ["dashboard_exposure", ["read"]],
    ["projects", ["read", "create", "update", "delete", "approve"]],
    ["assets", ["read", "create", "update", "delete"]],
    ["schedule", ["read", "create", "update", "delete"]],
    ["findings", ["read", "create", "update", "delete", "approve"]],
    ["finding_code", ["update"]],
    ["report", ["read", "create", "update", "approve", "print"]],
    ["report_all", ["update"]],
    ["resources", ["read"]],
    ["calendar", ["read"]],
    ["holidays", ["read", "create", "delete"]],
    ["leaves", ["read", "create", "delete"]],
    ["leaves_all", ["update"]],
    ["catalog", ["read", "create", "update", "delete", "approve"]],
    ["users", ["read", "create", "update", "delete"]],
    ["roles", ["read", "create", "update", "delete"]],
  ])("%s", (menu, want) => {
    expect(actionsOf(menu)).toEqual(want);
  });

  it("menu baru yang belum terdaftar tidak diblokir", () => {
    expect(actionsOf("something_new")).toEqual(["read", "create", "update", "delete", "approve", "print"]);
  });

  it.each(BUILT_IN_ROLES)("tidak ada hak bawaan %s yang ikut terblokir", (role) => {
    const blocked = permissionsFor(role).flatMap((p) =>
      ACTIONS.filter((a) => p[a] && !menuHasAction(p.menu_key, a)).map((a) => `${p.menu_key}.${a}`),
    );
    expect(blocked).toEqual([]);
  });
});
