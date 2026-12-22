import { describe, expect, it } from "vitest";
import { RoleKey, ScopeType } from "@prisma/client";
import {
  doesMembershipCoverTarget,
  findAuthorizingMembership,
  MembershipSummary,
} from "@/lib/auth/authorize";
import { CAPABILITIES } from "@/lib/auth/capabilities";

const instAMembership: MembershipSummary = {
  id: "m1",
  role: RoleKey.INSTITUTION_ADMIN,
  scopeType: ScopeType.INSTITUTION,
  manufacturerId: "mfg-1",
  clientId: "client-a",
  institutionId: "inst-a",
  capabilities: [],
  isActive: true,
};

const clientAMembership: MembershipSummary = {
  id: "m2",
  role: RoleKey.INTERMEDIARY_CLIENT_ADMIN,
  scopeType: ScopeType.CLIENT,
  manufacturerId: "mfg-1",
  clientId: "client-a",
  institutionId: null,
  capabilities: [],
  isActive: true,
};

const ownerMembership: MembershipSummary = {
  id: "m3",
  role: RoleKey.PLATFORM_OWNER,
  scopeType: ScopeType.GLOBAL,
  manufacturerId: null,
  clientId: null,
  institutionId: null,
  capabilities: [],
  isActive: true,
};

describe("doesMembershipCoverTarget", () => {
  it("allows Institution Admin to access their own institution", () => {
    expect(
      doesMembershipCoverTarget(instAMembership, {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-a",
        institutionId: "inst-a",
      })
    ).toBe(true);
  });

  it("blocks Institution Admin from accessing another institution (Scenario #9)", () => {
    expect(
      doesMembershipCoverTarget(instAMembership, {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-a",
        institutionId: "inst-b",
      })
    ).toBe(false);
  });

  it("allows Client Admin to access institutions under their client, but not other clients", () => {
    expect(
      doesMembershipCoverTarget(clientAMembership, {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-a",
        institutionId: "inst-a",
      })
    ).toBe(true);

    expect(
      doesMembershipCoverTarget(clientAMembership, {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-b",
        institutionId: "inst-other",
      })
    ).toBe(false);
  });

  it("rejects inactive memberships even for matching scope", () => {
    expect(
      doesMembershipCoverTarget(
        { ...instAMembership, isActive: false },
        {
          scopeType: ScopeType.INSTITUTION,
          manufacturerId: "mfg-1",
          clientId: "client-a",
          institutionId: "inst-a",
        }
      )
    ).toBe(false);
  });

  it("allows Platform Owner across global and tenant scopes", () => {
    expect(
      doesMembershipCoverTarget(ownerMembership, {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-b",
        institutionId: "inst-other",
      })
    ).toBe(true);
  });
});

describe("findAuthorizingMembership", () => {
  it("denies Institution Admin from managing clients even in their own hierarchy", () => {
    const match = findAuthorizingMembership(
      [instAMembership],
      CAPABILITIES.CLIENT_MANAGE,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: "mfg-1",
      }
    );
    expect(match).toBeNull();
  });

  it("permits Institution Admin to manage academics in their own institution", () => {
    const match = findAuthorizingMembership(
      [instAMembership],
      CAPABILITIES.ACADEMIC_MANAGE,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: "mfg-1",
        clientId: "client-a",
        institutionId: "inst-a",
      }
    );
    expect(match?.id).toBe("m1");
  });
});

