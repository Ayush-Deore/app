import { notFound, redirect } from "next/navigation";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { SubmissionsInboxWorkspace } from "@/components/SubmissionsInboxWorkspace";

export default async function InstitutionSubmissionsPage(context: {
  params: Promise<{ institutionId: string }>;
}) {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");

  const { institutionId } = await context.params;
  const institution = await db.institution.findUnique({
    where: { id: institutionId },
  });
  if (!institution) notFound();

  await requireAuthorizedScope(auth, CAPABILITIES.STUDENT_VIEW, {
    scopeType: ScopeType.INSTITUTION,
    manufacturerId: institution.manufacturerId,
    clientId: institution.clientId,
    institutionId: institution.id,
  });

  return (
    <SubmissionsInboxWorkspace
      institution={{
        id: institution.id,
        name: institution.name,
        code: institution.code,
      }}
    />
  );
}

