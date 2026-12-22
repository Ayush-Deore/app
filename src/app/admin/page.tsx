import { redirect } from "next/navigation";
import { getCurrentAuth } from "@/lib/auth/session";
import { AdminWorkspace } from "@/components/AdminWorkspace";

export default async function AdminPage() {
  const auth = await getCurrentAuth();
  if (!auth) {
    redirect("/login");
  }

  return <AdminWorkspace auth={auth} />;
}

