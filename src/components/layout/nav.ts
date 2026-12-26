import {
  Activity,
  BarChart3,
  Boxes,
  CalendarClock,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  Pill,
  ReceiptText,
  ScanBarcode,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

export interface NavItem {
  /** English label (also used for search keywords). */
  label: string;
  /** Translation key, e.g. "nav.dashboard". */
  labelKey: string;
  href: string;
  icon: LucideIcon;
  permission: Permission;
  keywords?: string;
}

export interface NavGroup {
  label: string;
  labelKey: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    labelKey: "nav.groups.overview",
    items: [{ label: "Dashboard", labelKey: "nav.dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:view", keywords: "home stats" }],
  },
  {
    label: "Catalog",
    labelKey: "nav.groups.catalog",
    items: [
      { label: "Medicines", labelKey: "nav.medicines", href: "/medicines", icon: Pill, permission: "medicines:view", keywords: "products drugs" },
      { label: "Categories", labelKey: "nav.categories", href: "/categories", icon: Tags, permission: "medicines:view" },
    ],
  },
  {
    label: "Stock",
    labelKey: "nav.groups.stock",
    items: [
      { label: "Inventory", labelKey: "nav.inventory", href: "/inventory", icon: Boxes, permission: "inventory:view", keywords: "stock batches adjust" },
      { label: "Expiry", labelKey: "nav.expiry", href: "/expiry", icon: CalendarClock, permission: "inventory:view", keywords: "expired expiring" },
    ],
  },
  {
    label: "Trade",
    labelKey: "nav.groups.trade",
    items: [
      { label: "Point of Sale", labelKey: "nav.pos", href: "/pos", icon: ScanBarcode, permission: "pos:use", keywords: "sell checkout cart" },
      { label: "Sales", labelKey: "nav.sales", href: "/sales", icon: ReceiptText, permission: "sales:view", keywords: "invoices history" },
      { label: "Purchases", labelKey: "nav.purchases", href: "/purchases", icon: ShoppingCart, permission: "purchases:view", keywords: "buy receive" },
      { label: "Suppliers", labelKey: "nav.suppliers", href: "/suppliers", icon: Truck, permission: "suppliers:view", keywords: "vendors" },
      { label: "Customers", labelKey: "nav.customers", href: "/customers", icon: Users, permission: "customers:view", keywords: "due clients" },
      { label: "Payment Due", labelKey: "nav.dues", href: "/dues", icon: HandCoins, permission: "customers:view", keywords: "baki credit owe collect" },
      { label: "Loyal Customers", labelKey: "nav.loyal", href: "/loyal", icon: HeartHandshake, permission: "customers:view", keywords: "regular refill reminder countdown" },
    ],
  },
  {
    label: "Finance",
    labelKey: "nav.groups.finance",
    items: [
      { label: "Expenses", labelKey: "nav.expenses", href: "/expenses", icon: Wallet, permission: "expenses:view", keywords: "costs bills" },
      { label: "Reports", labelKey: "nav.reports", href: "/reports", icon: BarChart3, permission: "reports:view", keywords: "analytics profit export" },
    ],
  },
  {
    label: "Administration",
    labelKey: "nav.groups.administration",
    items: [
      { label: "Users", labelKey: "nav.users", href: "/users", icon: UserCog, permission: "users:manage", keywords: "staff roles" },
      { label: "Activity Log", labelKey: "nav.activity", href: "/activity", icon: Activity, permission: "activity:view", keywords: "audit" },
      { label: "Settings", labelKey: "nav.settings", href: "/settings", icon: Settings, permission: "settings:manage", keywords: "pharmacy invoice" },
    ],
  },
];
