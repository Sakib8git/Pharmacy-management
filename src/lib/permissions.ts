import type { Role } from "@/types/domain";

/**
 * Role → permission map. Shared by the UI (to hide what a role cannot use)
 * and the server (which is the actual enforcement point).
 */
export const PERMISSIONS = [
  "dashboard:view",
  "medicines:view",
  "medicines:manage",
  "inventory:view",
  "inventory:manage",
  "pos:use",
  "sales:view",
  "purchases:view",
  "purchases:manage",
  "suppliers:view",
  "suppliers:manage",
  "customers:view",
  "customers:manage",
  "expenses:view",
  "expenses:manage",
  "reports:view",
  "users:manage",
  "settings:manage",
  "activity:view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  manager: [
    "dashboard:view",
    "medicines:view",
    "medicines:manage",
    "inventory:view",
    "inventory:manage",
    "pos:use",
    "sales:view",
    "purchases:view",
    "purchases:manage",
    "suppliers:view",
    "suppliers:manage",
    "customers:view",
    "customers:manage",
    "reports:view",
  ],
  salesman: ["pos:use", "sales:view", "customers:view", "medicines:view"],
  viewer: [
    "dashboard:view",
    "medicines:view",
    "inventory:view",
    "sales:view",
    "purchases:view",
    "suppliers:view",
    "customers:view",
    "reports:view",
  ],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsFor(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/** Where each role lands after signing in. */
export function homeFor(role: Role): string {
  return role === "salesman" ? "/pos" : "/dashboard";
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  salesman: "Salesman",
  viewer: "Viewer",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Full access to every module, users and settings.",
  manager: "Inventory, purchases, sales, suppliers, customers and reports.",
  salesman: "Point of sale and sales history.",
  viewer: "Read-only access to dashboards, stock, trade records and reports.",
};
