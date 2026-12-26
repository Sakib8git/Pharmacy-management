import type { Repositories } from "@/server/repositories/types";
import type { User } from "@/types/domain";

export type ActivityAction =
  | "medicine.created"
  | "medicine.updated"
  | "medicine.deleted"
  | "medicine.archived"
  | "medicine.restored"
  | "medicine.imported"
  | "category.created"
  | "category.updated"
  | "category.deleted"
  | "stock.adjusted"
  | "stock.in"
  | "stock.out"
  | "purchase.created"
  | "purchase.payment"
  | "sale.completed"
  | "customer.created"
  | "customer.updated"
  | "customer.deleted"
  | "customer.due_collected"
  | "supplier.created"
  | "supplier.updated"
  | "supplier.deleted"
  | "expense.created"
  | "expense.updated"
  | "expense.deleted"
  | "user.created"
  | "user.updated"
  | "user.password_reset"
  | "user.login"
  | "settings.updated";

export async function logActivity(
  r: Repositories,
  user: Pick<User, "id" | "name"> | null,
  action: ActivityAction,
  entityType: string,
  entityId: string | null,
  description: string,
) {
  await r.activity.create({
    action,
    entityType,
    entityId,
    description,
    userId: user?.id ?? null,
    userName: user?.name ?? "System",
  });
}
