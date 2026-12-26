"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/shared/brand-mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAppSettings, useCan } from "./app-settings";
import { useT } from "@/i18n/client";
import { NAV } from "./nav";

export function AppSidebar({ alertCount, refillCount = 0, debtorCount = 0 }: { alertCount: number; refillCount?: number; debtorCount?: number }) {
  const pathname = usePathname();
  const can = useCan();
  const { pharmacyName } = useAppSettings();
  const { setOpenMobile, isMobile } = useSidebar();
  const t = useT();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 pt-4 pb-2">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden rounded-md px-1 py-1" onClick={() => isMobile && setOpenMobile(false)}>
          <BrandMark className="size-8 shrink-0" />
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold text-sidebar-accent-foreground">MediLedger</div>
            <div className="truncate text-[11px] text-sidebar-foreground/60">{pharmacyName}</div>
          </div>
        </Link>
      </SidebarHeader>
      <SidebarContent className="scrollbar-thin px-1">
        {NAV.map((group) => {
          const items = group.items.filter((i) => can(i.permission));
          if (!items.length) return null;
          return (
            <SidebarGroup key={group.label} className="py-1.5">
              <SidebarGroupLabel className="text-[11px] tracking-wide text-sidebar-foreground/45 uppercase">{t(group.labelKey)}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          asChild
                          isActive={active}
                          tooltip={t(item.labelKey)}
                          className="text-sidebar-foreground/85 data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:[&_svg]:text-sidebar-primary"
                        >
                          <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                            <item.icon />
                            <span>{t(item.labelKey)}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.href === "/expiry" && alertCount > 0 && (
                          <SidebarMenuBadge className="bg-warning/20 text-warning">{alertCount}</SidebarMenuBadge>
                        )}
                        {item.href === "/dues" && debtorCount > 0 && (
                          <SidebarMenuBadge className="bg-warning/20 text-warning" title="Customers with payment due">
                            {debtorCount}
                          </SidebarMenuBadge>
                        )}
                        {item.href === "/loyal" && refillCount > 0 && (
                          <SidebarMenuBadge className="bg-warning/20 text-warning" title="Refills due">
                            {refillCount}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3 group-data-[collapsible=icon]:hidden">
        <div className="rounded-lg border border-sidebar-border bg-sidebar-accent/40 px-3 py-2 text-[11px] leading-relaxed text-sidebar-foreground/65">
          {t("nav.footer")}
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
