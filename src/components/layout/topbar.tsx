"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  Bell,
  CalendarX2,
  Check,
  LogOut,
  Monitor,
  Moon,
  PackageX,
  Pill,
  Search,
  Sun,
  TrendingDown,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout } from "@/features/auth/actions";
import { quickSearchMedicines, type QuickMedicineResult } from "@/features/search/actions";
import { cn } from "@/lib/utils";
import type { AlertSummary } from "@/server/services/alerts.service";
import { useAppSettings, useCan } from "./app-settings";
import { NAV } from "./nav";
import { LanguageSwitch, useT } from "@/i18n/client";

export function Topbar({ alerts }: { alerts: AlertSummary | null }) {
  return (
    <header className="no-print sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5" />
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1">
        <LanguageSwitch className="mr-1 hidden sm:flex" />
        {alerts && <Notifications alerts={alerts} />}
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}

function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<QuickMedicineResult[]>([]);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const can = useCan();
  const t = useT();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!can("medicines:view") || term.trim().length < 2) return;
    const handle = setTimeout(() => {
      startTransition(async () => {
        try {
          setResults(await quickSearchMedicines(term));
        } catch {
          setResults([]);
        }
      });
    }, 200);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const go = (href: string) => {
    setOpen(false);
    setTerm("");
    router.push(href);
  };

  const pages = NAV.flatMap((g) => g.items).filter((i) => can(i.permission));
  const medicineResults = term.trim().length >= 2 ? results : [];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:text-foreground"
      >
        <Search className="size-4" />
        <span className="hidden truncate sm:inline">{t("topbar.searchPlaceholder")}</span>
        <span className="sm:hidden">{t("topbar.searchShort")}</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search medicines and pages">
        <Command shouldFilter={false}>
        <CommandInput placeholder={t("topbar.searchDialog")} value={term} onValueChange={setTerm} />
        <CommandList>
          <CommandEmpty>{pending ? t("topbar.searching") : t("topbar.noResults")}</CommandEmpty>
          {medicineResults.length > 0 && (
            <CommandGroup heading={t("topbar.medicinesGroup")}>
              {medicineResults.map((m) => (
                <CommandItem key={m.id} value={`med-${m.id}`} onSelect={() => go(`/medicines/${m.id}`)}>
                  <Pill className="text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{m.detail}</div>
                  </div>
                  <span className={cn("num text-xs", m.stock === 0 ? "text-destructive" : "text-muted-foreground")}>
                    {m.stock} {m.unitType}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading={t("topbar.pagesGroup")}>
            {pages
              .filter((p) => !term.trim() || `${p.label} ${t(p.labelKey)} ${p.keywords ?? ""}`.toLowerCase().includes(term.trim().toLowerCase()))
              .map((p) => (
                <CommandItem key={p.href} value={p.href} onSelect={() => go(p.href)}>
                  <p.icon />
                  {t(p.labelKey)}
                </CommandItem>
              ))}
          </CommandGroup>
        </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

const ALERT_ICON = { expired: CalendarX2, out: PackageX, low: TrendingDown, expiring: AlertTriangle };
const ALERT_TONE = {
  expired: "bg-destructive/10 text-destructive",
  out: "bg-destructive/10 text-destructive",
  low: "bg-warning/15 text-warning",
  expiring: "bg-warning/15 text-warning",
};

function Notifications({ alerts }: { alerts: AlertSummary }) {
  const t = useT();
  const total = alerts.expired + alerts.outOfStock + alerts.lowStock + alerts.expiringSoon;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`${t("topbar.notifications")} (${total})`}>
          <Bell />
          {total > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="border-b px-4 py-3">
          <div className="text-sm font-semibold">{t("topbar.stockAlerts")}</div>
          <div className="mt-2 grid grid-cols-4 gap-2 text-center">
            {[
              [t("topbar.expired"), alerts.expired, "text-destructive"],
              [t("topbar.out"), alerts.outOfStock, "text-destructive"],
              [t("topbar.low"), alerts.lowStock, "text-warning"],
              [t("topbar.expiring"), alerts.expiringSoon, "text-warning"],
            ].map(([label, n, tone]) => (
              <div key={label as string} className="rounded-md bg-muted/60 py-1.5">
                <div className={cn("num text-base font-semibold", n ? (tone as string) : "text-muted-foreground")}>{n}</div>
                <div className="text-[10px] text-muted-foreground">{label}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {alerts.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
              <Check className="size-5 text-success" />
              {t("topbar.allHealthy")}
            </div>
          ) : (
            alerts.items.map((a) => {
              const Icon = ALERT_ICON[a.kind];
              return (
                <Link key={a.id} href={a.href} className="flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60">
                  <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md", ALERT_TONE[a.kind])}>
                    <Icon className="size-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{a.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{a.detail}</span>
                  </span>
                </Link>
              );
            })
          )}
        </div>
        <div className="flex border-t text-sm">
          <Link href="/inventory?status=low" className="flex-1 px-4 py-2.5 text-center text-muted-foreground hover:bg-muted/60 hover:text-foreground">
            {t("topbar.stockLevels")}
          </Link>
          <Link href="/expiry" className="flex-1 border-l px-4 py-2.5 text-center text-muted-foreground hover:bg-muted/60 hover:text-foreground">
            {t("topbar.expiryTracker")}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("topbar.theme")}>
          <Sun className="dark:hidden" />
          <Moon className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {[
          ["light", t("topbar.light"), Sun],
          ["dark", t("topbar.dark"), Moon],
          ["system", t("topbar.system"), Monitor],
        ].map(([value, label, Icon]) => {
          const I = Icon as typeof Sun;
          return (
            <DropdownMenuItem key={value as string} onClick={() => setTheme(value as string)}>
              <I />
              {label as string}
              {theme === value && <Check className="ml-auto" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { user } = useAppSettings();
  const t = useT();
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="ml-1 flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 transition-colors hover:bg-muted">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary">{initials}</span>
          <span className="hidden text-left leading-tight md:block">
            <span className="block text-sm font-medium">{user.name}</span>
            <span className="block text-[11px] text-muted-foreground">{t(`roles.${user.role}`)}</span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        <div className="px-2 py-1.5 sm:hidden">
          <LanguageSwitch />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound />
            {t("topbar.profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => logout()}>
          <LogOut />
          {t("topbar.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
