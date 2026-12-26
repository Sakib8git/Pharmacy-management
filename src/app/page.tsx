import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";
import { homeFor } from "@/lib/permissions";

export default async function Home() {
  const user = await getCurrentUser();
  redirect(user ? homeFor(user.role) : "/login");
}
