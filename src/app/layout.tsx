import type { Metadata } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import { Providers } from "@/components/providers";
import { I18nProvider } from "@/i18n/client";
import { getDictionary, getLocale } from "@/i18n/server";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
// Bangla glyphs (Inter has none); used automatically as the fallback for Bengali text.
const bengali = Noto_Sans_Bengali({ variable: "--font-bengali", subsets: ["bengali"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "MediLedger — Pharmacy Management", template: "%s · MediLedger" },
  description: "Inventory, sales, purchases and reporting for your pharmacy.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${bengali.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <I18nProvider locale={locale} dict={getDictionary(locale)} fallback={getDictionary("en")}>
          <Providers>{children}</Providers>
        </I18nProvider>
      </body>
    </html>
  );
}
