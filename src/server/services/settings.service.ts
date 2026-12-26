import type { Repositories } from "@/server/repositories/types";
import type { Settings, User } from "@/types/domain";
import { logActivity } from "./activity";
import { withDefaults } from "./settings-defaults";

export async function getSettings(repos: Repositories, branchId: string): Promise<Settings> {
  return withDefaults(await repos.settings.get(branchId));
}

export async function updateSettings(repos: Repositories, user: User, branchId: string, patch: Partial<Settings>) {
  return repos.transaction(async (r) => {
    const current = await getSettings(r, branchId);
    const next = { ...current, ...patch };
    await r.settings.save(branchId, next);
    await logActivity(r, user, "settings.updated", "settings", branchId, "Pharmacy settings updated");
    return next;
  });
}
