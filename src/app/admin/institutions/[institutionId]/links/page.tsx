import { notFound, redirect } from "next/navigation";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { SubmissionLinksWorkspace } from "@/components/SubmissionLinksWorkspace";

export default async function InstitutionLinksPage(context: {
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

  const [assignmentVersions, students] = await Promise.all([
    db.formAssignmentVersion.findMany({
      where: {
        isActive: true,
        assignment: { institutionId: institution.id, isActive: true },
      },
      orderBy: { createdAt: "desc" },
      include: {
        assignment: { select: { name: true } },
        templateVersion: {
          select: {
            versionNumber: true,
            template: { select: { name: true } },
          },
        },
      },
    }),
    db.student.findMany({
      where: { institutionId: institution.id },
      orderBy: { fullName: "asc" },
      take: 200,
      select: { id: true, fullName: true, admissionNumber: true },
    }),
  ]);

  return (
    <SubmissionLinksWorkspace
      institution={{
        id: institution.id,
        name: institution.name,
        code: institution.code,
      }}
      assignmentVersions={assignmentVersions.map((av) => ({
        id: av.id,
        label: `${av.assignment.name} — ${av.templateVersion.template.name} v${av.templateVersion.versionNumber} (Assignment v${av.versionNumber})`,
      }))}
      students={students}
    />
  );
}

