import { redirect } from "next/navigation";
import { getCurrentAuth } from "@/lib/auth/session";

export default async function HomePage() {
  const auth = await getCurrentAuth();
  if (auth) {
    redirect("/admin");
  }
  redirect("/login");
}

