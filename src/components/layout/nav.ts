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
  label: string;
  href: string;
  icon: LucideIcon;
  permission: Permission;
  keywords?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:view", keywords: "home stats" }],
  },
  {
    label: "Catalog",
    items: [
      { label: "Medicines", href: "/medicines", icon: Pill, permission: "medicines:view", keywords: "products drugs" },
      { label: "Categories", href: "/categories", icon: Tags, permission: "medicines:view" },
    ],
  },
  {
    label: "Stock",
    items: [
      { label: "Inventory", href: "/inventory", icon: Boxes, permission: "inventory:view", keywords: "stock batches adjust" },
      { label: "Expiry", href: "/expiry", icon: CalendarClock, permission: "inventory:view", keywords: "expired expiring" },
    ],
  },
  {
    label: "Trade",
    items: [
      { label: "Point of Sale", href: "/pos", icon: ScanBarcode, permission: "pos:use", keywords: "sell checkout cart" },
      { label: "Sales", href: "/sales", icon: ReceiptText, permission: "sales:view", keywords: "invoices history" },
      { label: "Purchases", href: "/purchases", icon: ShoppingCart, permission: "purchases:view", keywords: "buy receive" },
      { label: "Suppliers", href: "/suppliers", icon: Truck, permission: "suppliers:view", keywords: "vendors" },
      { label: "Customers", href: "/customers", icon: Users, permission: "customers:view", keywords: "due clients" },
      { label: "Payment Due", href: "/dues", icon: HandCoins, permission: "customers:view", keywords: "baki credit owe collect" },
      { label: "Loyal Customers", href: "/loyal", icon: HeartHandshake, permission: "customers:view", keywords: "regular refill reminder countdown" },
    ],
  },
  {
    label: "Finance",
    items: [
      { label: "Expenses", href: "/expenses", icon: Wallet, permission: "expenses:view", keywords: "costs bills" },
      { label: "Reports", href: "/reports", icon: BarChart3, permission: "reports:view", keywords: "analytics profit export" },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Users", href: "/users", icon: UserCog, permission: "users:manage", keywords: "staff roles" },
      { label: "Activity Log", href: "/activity", icon: Activity, permission: "activity:view", keywords: "audit" },
      { label: "Settings", href: "/settings", icon: Settings, permission: "settings:manage", keywords: "pharmacy invoice" },
    ],
  },
];
