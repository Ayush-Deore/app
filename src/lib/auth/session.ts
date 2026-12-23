import { cookies } from "next/headers";
import { UserStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { generateOpaqueToken, hashToken } from "@/lib/auth/crypto";
import { AuthContext } from "@/lib/auth/authorize";

export const SESSION_COOKIE_NAME = "layersdeep_session";
const SESSION_TTL_HOURS = 12;

export async function createUserSession(
  userId: string,
  meta?: { userAgent?: string | null; ipAddress?: string | null }
): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const token = generateOpaqueToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    },
  });

  return { token, expiresAt, sessionId: session.id };
}

export async function setSessionCookie(
  token: string,
  expiresAt: Date
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getAuthContextFromToken(
  token: string | undefined | null
): Promise<AuthContext | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const now = new Date();

  const session = await db.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          memberships: {
            where: { isActive: true },
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.revokedAt !== null || session.expiresAt <= now) return null;
  if (session.user.status !== UserStatus.ACTIVE) return null;

  return {
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    sessionId: session.id,
    mfaEnabled: session.user.mfaEnabled,
    memberships: session.user.memberships.map((m) => ({
      id: m.id,
      role: m.role,
      scopeType: m.scopeType,
      manufacturerId: m.manufacturerId,
      clientId: m.clientId,
      institutionId: m.institutionId,
      capabilities: m.capabilities,
      isActive: m.isActive,
    })),
  };
}

export async function getCurrentAuth(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthContextFromToken(token);
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const result = await db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

