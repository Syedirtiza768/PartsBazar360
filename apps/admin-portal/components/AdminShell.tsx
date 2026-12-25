"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppShell, type NavItem } from "@repo/ui/app-shell";
import { Spinner } from "@repo/ui/spinner";
import {
  GaugeIcon,
  ClipboardIcon,
  GridIcon,
  StoreIcon,
  TruckIcon,
  MessageIcon,
  FileTextIcon,
  TagIcon,
  CreditCardIcon,
  PackageIcon,
} from "@repo/ui/icons";
import { getStaffHomePath, useAdminAuth } from "@/lib/auth-context";

const NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", icon: GaugeIcon },
  { label: "Orders", href: "/orders", icon: TruckIcon, matchPrefix: true },
  { label: "Support", href: "/support", icon: MessageIcon, matchPrefix: true },
  {
    label: "Catalog queues",
    href: "/catalog",
    icon: ClipboardIcon,
    matchPrefix: true,
  },
  {
    label: "Operations",
    href: "/operations",
    icon: GridIcon,
    matchPrefix: true,
  },
  {
    label: "RealTrack bridge",
    href: "/realtrack-bridge",
    icon: GridIcon,
    matchPrefix: true,
  },
  {
    label: "SalvageOS",
    href: "/salvageos",
    icon: TruckIcon,
    matchPrefix: true,
  },
  { label: "Listings", href: "/listings", icon: PackageIcon, matchPrefix: true },
  { label: "Sellers", href: "/sellers", icon: StoreIcon, matchPrefix: true },
  { label: "Trade accounts", href: "/trade", icon: StoreIcon, matchPrefix: true },
  { label: "Coupons", href: "/coupons", icon: TagIcon, matchPrefix: true },
  {
    label: "Payment links",
    href: "/payment-links",
    icon: CreditCardIcon,
    matchPrefix: true,
  },
  { label: "Blog CMS", href: "/blog", icon: FileTextIcon, matchPrefix: true },
  {
    label: "Payment settings",
    href: "/settings",
    icon: CreditCardIcon,
    matchPrefix: true,
  },
];

/** Centred, responsive status screen for the pre-authenticated states. */
function AuthGate({ message }: { message: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gutter py-16 text-center">
      <Spinner />
      <p className="mt-4 text-sm text-graphite-600">{message}</p>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const {
    ready,
    isAdmin,
    isSeoEditor,
    isPaymentLinksAdmin,
    user,
    logout,
  } = useAdminAuth();
  const pathname = usePathname();
  const router = useRouter();
  // `trailingSlash: true` means the live path carries the slash.
  const isLogin = pathname === "/login" || pathname === "/login/";
  const isBlogRoute = pathname === "/blog" || pathname.startsWith("/blog/");
  const isCouponRoute =
    pathname === "/coupons" || pathname.startsWith("/coupons/");
  const isSettingsRoute =
    pathname === "/settings" || pathname.startsWith("/settings/");
  const isPaymentLinksRoute =
    pathname === "/payment-links" || pathname.startsWith("/payment-links/");
  const isPlatformAdmin = user?.role === "ADMIN";
  const nav = isSeoEditor
    ? NAV_ITEMS.filter((item) => item.href === "/blog")
    : isPaymentLinksAdmin
      ? NAV_ITEMS.filter((item) => item.href === "/payment-links")
      : isPlatformAdmin
        ? NAV_ITEMS
        : NAV_ITEMS.filter(
            (item) =>
              item.href !== "/coupons" &&
              item.href !== "/settings" &&
              item.href !== "/payment-links" &&
              item.href !== "/listings",
          );

  useEffect(() => {
    if (!ready || isLogin) return;
    if (!isAdmin) router.replace("/login");
    else if (isSeoEditor && !isBlogRoute)
      router.replace(getStaffHomePath(user?.role));
    else if (isPaymentLinksAdmin && !isPaymentLinksRoute)
      router.replace(getStaffHomePath(user?.role));
    else if (!isPlatformAdmin && (isCouponRoute || isSettingsRoute))
      router.replace(getStaffHomePath(user?.role));
    else if (!isPlatformAdmin && !isPaymentLinksAdmin && isPaymentLinksRoute)
      router.replace(getStaffHomePath(user?.role));
  }, [
    ready,
    isAdmin,
    isLogin,
    isSeoEditor,
    isBlogRoute,
    isPaymentLinksAdmin,
    isPaymentLinksRoute,
    isCouponRoute,
    isSettingsRoute,
    isPlatformAdmin,
    user?.role,
    router,
  ]);

  if (isLogin) {
    return <>{children}</>;
  }

  if (!ready) return <AuthGate message="Checking admin session…" />;
  if (!isAdmin) return <AuthGate message="Redirecting to sign in…" />;
  if (isSeoEditor && !isBlogRoute) {
    return <AuthGate message="Opening Blog CMS…" />;
  }
  if (isPaymentLinksAdmin && !isPaymentLinksRoute) {
    return <AuthGate message="Opening Payment Links workspace…" />;
  }
  if (!isPlatformAdmin && (isCouponRoute || isSettingsRoute)) {
    return <AuthGate message="Opening your staff workspace…" />;
  }
  if (!isPlatformAdmin && !isPaymentLinksAdmin && isPaymentLinksRoute) {
    return <AuthGate message="Opening your staff workspace…" />;
  }

  const initial = (user?.name || user?.email || "A").charAt(0).toUpperCase();

  return (
    <AppShell
      brand="PartsBazar"
      brandAccent="360"
      logo={<Image src="/admin/brand/partsbazar360-horizontal.svg" alt="PartsBazar360" width={160} height={32} unoptimized className="h-8 w-auto" />}
      subtitle={
        isSeoEditor
          ? "SEO content workspace"
          : isPaymentLinksAdmin
            ? "Payment Links workspace"
            : "Admin console"
      }
      nav={nav}
      currentPath={pathname}
      LinkComponent={Link}
      navLabel="Admin navigation"
      account={
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-100 font-semibold text-blue-700">
            {initial}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {user?.name || "Platform Admin"}
            </p>
            <p className="truncate text-xs text-graphite-600">
              {user?.email || "admin@partsbazar360.com"}
            </p>
          </div>
        </div>
      }
      accountActions={
        <button
          type="button"
          onClick={logout}
          className="w-full touch-target rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
        >
          Sign out
        </button>
      }
    >
      {children}
    </AppShell>
  );
}
