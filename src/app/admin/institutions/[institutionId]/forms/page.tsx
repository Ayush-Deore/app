import { notFound, redirect } from "next/navigation";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { FormAssignmentWorkspace } from "@/components/FormAssignmentWorkspace";

export default async function InstitutionFormsPage(context: {
  params: Promise<{ institutionId: string }>;
}) {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");

  const { institutionId } = await context.params;
  const institution = await db.institution.findUnique({
    where: { id: institutionId },
    include: {
      academicYears: { orderBy: [{ isCurrent: "desc" }, { name: "desc" }] },
    },
  });
  if (!institution) notFound();

  await requireAuthorizedScope(auth, CAPABILITIES.INSTITUTION_VIEW, {
    scopeType: ScopeType.INSTITUTION,
    manufacturerId: institution.manufacturerId,
    clientId: institution.clientId,
    institutionId: institution.id,
  });

  return (
    <FormAssignmentWorkspace
      institution={{
        id: institution.id,
        name: institution.name,
        code: institution.code,
      }}
      academicYears={institution.academicYears.map((y) => ({
        id: y.id,
        name: y.name,
      }))}
    />
  );
}

