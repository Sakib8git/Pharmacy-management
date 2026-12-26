"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

/** Shows a toast when the user was redirected away from a page they cannot access. */
export function DeniedToast() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (params.get("denied") === "1") {
      toast.error("You don't have access to that page.");
      router.replace(pathname);
    }
  }, [params, pathname, router]);
  return null;
}
