import { NextRequest, NextResponse } from "next/server";
import { Prisma, ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { AuthorizationError } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const clientIdFilter = req.nextUrl.searchParams.get("clientId") || undefined;
    const institutionIdFilter =
      req.nextUrl.searchParams.get("institutionId") || undefined;
    const academicYearIdFilter =
      req.nextUrl.searchParams.get("academicYearId") || undefined;

    const hasGlobal = auth.memberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL && m.isActive
    );
    const mfgIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.MANUFACTURER && m.manufacturerId)
      .map((m) => m.manufacturerId as string);
    const clientIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.CLIENT && m.clientId)
      .map((m) => m.clientId as string);
    const instIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.INSTITUTION && m.institutionId)
      .map((m) => m.institutionId as string);

    const institutionScopeWhere: Prisma.InstitutionWhereInput = {
      ...(clientIdFilter ? { clientId: clientIdFilter } : {}),
      ...(institutionIdFilter ? { id: institutionIdFilter } : {}),
      ...(hasGlobal
        ? {}
        : {
            OR: [
              ...(mfgIds.length ? [{ manufacturerId: { in: mfgIds } }] : []),
              ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
              ...(instIds.length ? [{ id: { in: instIds } }] : []),
            ],
          }),
    };

    const authorizedInstitutions = await db.institution.findMany({
      where: institutionScopeWhere,
      select: { id: true, clientId: true },
    });
    const allowedInstIds = authorizedInstitutions.map((i) => i.id);
    const allowedClientIds = Array.from(
      new Set(authorizedInstitutions.map((i) => i.clientId))
    );

    const [studentCount, submissionGroups, mediaAgg] = await Promise.all([
      db.student.count({
        where: {
          institutionId: { in: allowedInstIds },
          ...(academicYearIdFilter
            ? { enrollments: { some: { academicYearId: academicYearIdFilter } } }
            : {}),
        },
      }),
      db.submission.groupBy({
        by: ["status"],
        where: {
          institutionId: { in: allowedInstIds },
          ...(academicYearIdFilter
            ? {
                assignmentVersion: {
                  assignment: { academicYearId: academicYearIdFilter },
                },
              }
            : {}),
        },
        _count: { _all: true },
      }),
      db.mediaAsset.aggregate({
        where: { institutionId: { in: allowedInstIds } },
        _sum: { sizeBytes: true },
        _count: { _all: true },
      }),
    ]);

    const submissionsByStatus: Record<string, number> = {};
    let totalSubmissions = 0;
    for (const grp of submissionGroups) {
      submissionsByStatus[grp.status] = grp._count._all;
      totalSubmissions += grp._count._all;
    }

    return NextResponse.json({
      metrics: {
        clients: allowedClientIds.length,
        institutions: allowedInstIds.length,
        students: studentCount,
        totalSubmissions,
        submissionsByStatus,
        storageBytes: mediaAgg._sum.sizeBytes ?? 0,
        mediaCount: mediaAgg._count._all,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
