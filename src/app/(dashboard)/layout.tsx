import { Suspense } from "react";
import { cookies } from "next/headers";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppSettingsProvider } from "@/components/layout/app-settings";
import { Topbar } from "@/components/layout/topbar";
import { DeniedToast } from "@/components/layout/denied-toast";
import { requirePage } from "@/server/auth/current-user";
import { getSettings } from "@/server/services/settings.service";
import { getAlertSummary } from "@/server/services/alerts.service";
import { countRefillsDue } from "@/server/services/loyal.service";
import { countDebtors } from "@/server/services/dues.service";
import { can } from "@/lib/permissions";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const { user, repos, branchId } = await requirePage();
  const settings = await getSettings(repos, branchId);
  const alerts = can(user.role, "inventory:view") ? await getAlertSummary(repos, branchId, settings.expiryAlertDays) : null;
  const refillCount = can(user.role, "customers:view") ? await countRefillsDue(repos) : 0;
  const debtorCount = can(user.role, "customers:view") ? await countDebtors(repos) : 0;
  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <AppSettingsProvider
      value={{
        currency: settings.currency,
        dateFormat: settings.dateFormat,
        pharmacyName: settings.pharmacyName,
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      }}
    >
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar alertCount={alerts ? alerts.expired + alerts.expiringSoon : 0} refillCount={refillCount} debtorCount={debtorCount} />
        <SidebarInset className="min-w-0">
          <Topbar alerts={alerts} />
          <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</div>
        </SidebarInset>
      </SidebarProvider>
      <Suspense fallback={null}>
        <DeniedToast />
      </Suspense>
    </AppSettingsProvider>
  );
}
