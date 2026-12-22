import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES, hasCapability } from "@/lib/auth/capabilities";
import { FormBuilderWorkspace } from "@/components/FormBuilderWorkspace";

export default async function FormsAdminPage() {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");

  const canPublish = auth.memberships.some((m) =>
    hasCapability(m.role, m.capabilities, CAPABILITIES.FORM_PUBLISH)
  );
  if (!canPublish) redirect("/admin");

  const manufacturers = await db.manufacturer.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });

  return <FormBuilderWorkspace manufacturers={manufacturers} />;
}

