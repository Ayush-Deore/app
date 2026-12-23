import { notFound, redirect } from "next/navigation";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { ProductionBatchesWorkspace } from "@/components/ProductionBatchesWorkspace";

export default async function InstitutionBatchesPage(context: {
  params: Promise<{ institutionId: string }>;
}) {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");

  const { institutionId } = await context.params;
  const institution = await db.institution.findUnique({
    where: { id: institutionId },
    include: {
      academicYears: {
        orderBy: [{ isCurrent: "desc" }, { name: "desc" }],
        select: { id: true, name: true, isCurrent: true },
      },
    },
  });
  if (!institution) notFound();

  await requireAuthorizedScope(auth, CAPABILITIES.STUDENT_VIEW, {
    scopeType: ScopeType.INSTITUTION,
    manufacturerId: institution.manufacturerId,
    clientId: institution.clientId,
    institutionId: institution.id,
  });

  return (
    <ProductionBatchesWorkspace
      institution={{
        id: institution.id,
        name: institution.name,
        code: institution.code,
      }}
      academicYears={institution.academicYears}
    />
  );
}
