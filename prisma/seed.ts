import { PrismaClient, RoleKey, ScopeType, UserStatus } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/crypto";

const prisma = new PrismaClient();

async function main() {
  const manufacturer = await prisma.manufacturer.upsert({
    where: { code: "AVRA_MFG" },
    update: {},
    create: {
      name: "Avra ID Solutions",
      code: "AVRA_MFG",
    },
  });

  const clientA = await prisma.client.upsert({
    where: {
      manufacturerId_code: {
        manufacturerId: manufacturer.id,
        code: "CLIENT_ALPHA",
      },
    },
    update: {},
    create: {
      manufacturerId: manufacturer.id,
      name: "Alpha Education Partners",
      code: "CLIENT_ALPHA",
    },
  });

  const clientB = await prisma.client.upsert({
    where: {
      manufacturerId_code: {
        manufacturerId: manufacturer.id,
        code: "CLIENT_BETA",
      },
    },
    update: {},
    create: {
      manufacturerId: manufacturer.id,
      name: "Beta School Network",
      code: "CLIENT_BETA",
    },
  });

  const instA = await prisma.institution.upsert({
    where: {
      clientId_code: {
        clientId: clientA.id,
        code: "ST_XAVIER_SYNTH",
      },
    },
    update: {},
    create: {
      manufacturerId: manufacturer.id,
      clientId: clientA.id,
      name: "Synthetic Public School A",
      code: "ST_XAVIER_SYNTH",
    },
  });

  const instB = await prisma.institution.upsert({
    where: {
      clientId_code: {
        clientId: clientB.id,
        code: "GREENWOOD_SYNTH",
      },
    },
    update: {},
    create: {
      manufacturerId: manufacturer.id,
      clientId: clientB.id,
      name: "Synthetic Public School B",
      code: "GREENWOOD_SYNTH",
    },
  });

  for (const inst of [instA, instB]) {
    await prisma.academicYear.upsert({
      where: {
        institutionId_name: {
          institutionId: inst.id,
          name: "2026-2027",
        },
      },
      update: {},
      create: {
        institutionId: inst.id,
        name: "2026-2027",
        isCurrent: true,
      },
    });
  }

  const defaultPassHash = await hashPassword("ChangeMe123!");

  const owner = await prisma.user.upsert({
    where: { email: "owner@layersdeep.local" },
    update: {},
    create: {
      email: "owner@layersdeep.local",
      name: "Platform Owner",
      passwordHash: defaultPassHash,
      status: UserStatus.ACTIVE,
      activatedAt: new Date(),
    },
  });

  const existingOwnerMembership = await prisma.adminMembership.findFirst({
    where: { userId: owner.id, role: RoleKey.PLATFORM_OWNER },
  });
  if (!existingOwnerMembership) {
    await prisma.adminMembership.create({
      data: {
        userId: owner.id,
        role: RoleKey.PLATFORM_OWNER,
        scopeType: ScopeType.GLOBAL,
        capabilities: [],
      },
    });
  }

  const instAdminA = await prisma.user.upsert({
    where: { email: "admin.a@layersdeep.local" },
    update: {},
    create: {
      email: "admin.a@layersdeep.local",
      name: "Institution A Admin",
      passwordHash: defaultPassHash,
      status: UserStatus.ACTIVE,
      activatedAt: new Date(),
    },
  });

  const existingInstAMembership = await prisma.adminMembership.findFirst({
    where: { userId: instAdminA.id, institutionId: instA.id },
  });
  if (!existingInstAMembership) {
    await prisma.adminMembership.create({
      data: {
        userId: instAdminA.id,
        role: RoleKey.INSTITUTION_ADMIN,
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: manufacturer.id,
        clientId: clientA.id,
        institutionId: instA.id,
        capabilities: [],
      },
    });
  }

  console.log("Seeded synthetic tenants and admins:", {
    manufacturer: manufacturer.code,
    clients: [clientA.code, clientB.code],
    institutions: [instA.code, instB.code],
    users: [owner.email, instAdminA.email],
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

