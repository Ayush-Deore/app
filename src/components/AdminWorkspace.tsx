"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuthContext } from "@/lib/auth/authorize";
import { CAPABILITIES, hasCapability } from "@/lib/auth/capabilities";

interface ClientItem {
  id: string;
  manufacturerId: string;
  name: string;
  code: string;
  status: string;
  _count?: { institutions: number };
}

interface InstitutionItem {
  id: string;
  manufacturerId: string;
  clientId: string;
  name: string;
  code: string;
  status: string;
  client?: { id: string; name: string; code: string };
}

interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  status: "INVITED" | "ACTIVE" | "SUSPENDED";
  memberships: Array<{
    id: string;
    role: string;
    scopeType: string;
    client?: { name: string } | null;
    institution?: { name: string } | null;
  }>;
}

interface AuditEventItem {
  id: string;
  action: string;
  outcome: string;
  entityType: string;
  scopeType: string;
  createdAt: string;
  actor?: { email: string } | null;
}

interface LoginEventItem {
  id: string;
  emailAttempted: string;
  success: boolean;
  reason: string | null;
  createdAt: string;
}

interface DashboardMetrics {
  clients: number;
  institutions: number;
  students: number;
  totalSubmissions: number;
  submissionsByStatus: Record<string, number>;
  storageBytes: number;
  mediaCount: number;
}

export function AdminWorkspace({ auth }: { auth: AuthContext }) {
  const router = useRouter();
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [institutions, setInstitutions] = useState<InstitutionItem[]>([]);
  const [admins, setAdmins] = useState<AdminUserItem[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [loginEvents, setLoginEvents] = useState<LoginEventItem[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [filterClientId, setFilterClientId] = useState("");
  const [filterInstitutionId, setFilterInstitutionId] = useState("");
  const [auditOutcomeFilter, setAuditOutcomeFilter] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");

  const [mfaEnabled, setMfaEnabled] = useState(Boolean(auth.mfaEnabled));
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    qrSvg: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");

  const [newClientName, setNewClientName] = useState("");
  const [newClientCode, setNewClientCode] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newInstName, setNewInstName] = useState("");
  const [newInstCode, setNewInstCode] = useState("");
  const [newInstClientId, setNewInstClientId] = useState("");

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteInstId, setInviteInstId] = useState("");

  const loadData = useCallback(async () => {
    setError(null);
    const metricsParams = new URLSearchParams();
    if (filterClientId) metricsParams.set("clientId", filterClientId);
    if (filterInstitutionId)
      metricsParams.set("institutionId", filterInstitutionId);

    const auditParams = new URLSearchParams();
    if (auditOutcomeFilter) auditParams.set("outcome", auditOutcomeFilter);
    if (auditActionFilter.trim())
      auditParams.set("action", auditActionFilter.trim());

    const [cRes, iRes, aRes, logRes, mRes] = await Promise.all([
      fetch("/api/orgs/clients"),
      fetch("/api/orgs/institutions"),
      fetch("/api/admins"),
      fetch(`/api/audit?${auditParams.toString()}`),
      fetch(`/api/dashboard/metrics?${metricsParams.toString()}`),
    ]);

    if (cRes.ok) {
      const cData = await cRes.json();
      setClients(cData.clients ?? []);
      if (!newInstClientId && cData.clients?.[0]?.id) {
        setNewInstClientId(cData.clients[0].id);
      }
    }
    if (iRes.ok) {
      const iData = await iRes.json();
      setInstitutions(iData.institutions ?? []);
      if (!inviteInstId && iData.institutions?.[0]?.id) {
        setInviteInstId(iData.institutions[0].id);
      }
    }
    if (aRes.ok) {
      const aData = await aRes.json();
      setAdmins(aData.admins ?? []);
    }
    if (logRes.ok) {
      const logData = await logRes.json();
      setAuditEvents(logData.events ?? []);
      setLoginEvents(logData.loginEvents ?? []);
    }
    if (mRes.ok) {
      const mData = await mRes.json();
      setMetrics(mData.metrics ?? null);
    }
  }, [
    auditActionFilter,
    auditOutcomeFilter,
    filterClientId,
    filterInstitutionId,
    inviteInstId,
    newInstClientId,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleCreateInstitution(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/orgs/institutions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: newInstClientId,
        name: newInstName,
        code: newInstCode,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to create institution");
      return;
    }
    setNewInstName("");
    setNewInstCode("");
    setNotice(`Created institution ${data.institution.name}`);
    await loadData();
  }

  async function handleInviteAdmin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: inviteEmail,
        name: inviteName,
        role: "INSTITUTION_ADMIN",
        scopeType: "INSTITUTION",
        institutionId: inviteInstId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to invite admin");
      return;
    }
    setInviteEmail("");
    setInviteName("");
    setNotice(
      data.activationToken
        ? `Invited ${data.admin.email}. Dev activation token: ${data.activationToken}`
        : `Invited ${data.admin.email}`
    );
    await loadData();
  }

  async function toggleAdminStatus(
    userId: string,
    nextStatus: "ACTIVE" | "SUSPENDED"
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/admins/${userId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to update admin status");
      return;
    }
    setNotice(
      `Updated ${data.admin.email} to ${data.admin.status} (revoked sessions: ${data.revokedSessions})`
    );
    await loadData();
  }

  async function handleCreateClient(e: FormEvent) {
    e.preventDefault();
    const manufacturerId = clients[0]?.manufacturerId;
    if (!manufacturerId) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/orgs/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manufacturerId,
        name: newClientName,
        code: newClientCode,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to create client");
      return;
    }
    setNewClientName("");
    setNewClientCode("");
    setNotice(`Created client ${data.client.name}`);
    await loadData();
  }

  async function toggleClientStatus(
    clientId: string,
    nextStatus: "ACTIVE" | "SUSPENDED"
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/orgs/clients/${clientId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to update client status");
      return;
    }
    setNotice(`Updated client ${data.client.name} to ${data.client.status}`);
    await loadData();
  }

  async function handleStartMfa() {
    setError(null);
    const res = await fetch("/api/auth/mfa/setup", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to start MFA setup");
      return;
    }
    setMfaSetup({ secret: data.secret, qrSvg: data.qrSvg });
  }

  async function handleVerifyMfa(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/mfa/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: mfaCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Invalid MFA code");
      return;
    }
    setMfaEnabled(true);
    setMfaSetup(null);
    setMfaCode("");
    setNotice("Two-factor authentication (TOTP) is now enabled on your account.");
  }

  async function handleDisableMfa() {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/auth/mfa/disable", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to disable MFA");
      return;
    }
    setMfaEnabled(false);
    setMfaSetup(null);
    setMfaCode("");
    setNotice("TOTP MFA has been suspended/disabled on your account.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Layersdeep — Scope &amp; Access Foundation
          </h1>
          <p className="text-sm text-slate-600">
            Signed in as <span className="font-medium">{auth.name}</span> (
            {auth.email}) ·{" "}
            {auth.memberships
              .map((m) => `${m.role} (${m.scopeType})`)
              .join(", ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {auth.memberships.some((m) =>
            hasCapability(
              m.role,
              m.capabilities,
              CAPABILITIES.SUBMISSION_APPROVE_MANUFACTURER
            )
          ) && (
            <Link
              href="/admin/manufacturer/review"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Manufacturer Review &amp; Approval
            </Link>
          )}
          {auth.memberships.some((m) =>
            hasCapability(m.role, m.capabilities, CAPABILITIES.FORM_PUBLISH)
          ) && (
            <Link
              href="/admin/forms"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Form Templates
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign Out
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {metrics && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Operations Overview
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={filterClientId}
                onChange={(e) => {
                  setFilterClientId(e.target.value);
                  setFilterInstitutionId("");
                }}
                className="rounded border border-slate-300 px-2 py-1"
              >
                <option value="">All Clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={filterInstitutionId}
                onChange={(e) => setFilterInstitutionId(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1"
              >
                <option value="">All Institutions</option>
                {institutions
                  .filter(
                    (i) => !filterClientId || i.clientId === filterClientId
                  )
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Clients</p>
              <p className="text-xl font-semibold text-slate-900">
                {metrics.clients}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Institutions</p>
              <p className="text-xl font-semibold text-slate-900">
                {metrics.institutions}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Students</p>
              <p className="text-xl font-semibold text-slate-900">
                {metrics.students}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Submissions</p>
              <p className="text-xl font-semibold text-slate-900">
                {metrics.totalSubmissions}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Mfg Review:{" "}
                {metrics.submissionsByStatus.MANUFACTURER_REVIEW ?? 0} · Locked:{" "}
                {metrics.submissionsByStatus.PRODUCTION_LOCKED ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Photo Storage</p>
              <p className="text-xl font-semibold text-slate-900">
                {(metrics.storageBytes / (1024 * 1024)).toFixed(2)} MB
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {metrics.mediaCount} file(s)
              </p>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Authorized Clients ({clients.length})
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {clients.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-medium text-slate-900">{c.name}</span>
                  <span className="ml-2 text-xs text-slate-500">{c.code}</span>
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      c.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {c._count?.institutions ?? 0} institutions
                  </span>
                  {auth.memberships.some((m) =>
                    hasCapability(m.role, m.capabilities, CAPABILITIES.CLIENT_MANAGE)
                  ) && (
                    <button
                      type="button"
                      onClick={() =>
                        void toggleClientStatus(
                          c.id,
                          c.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"
                        )
                      }
                      className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      {c.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
                    </button>
                  )}
                </div>
              </li>
            ))}
            {clients.length === 0 && (
              <li className="py-2 text-slate-500">
                No client-level memberships in scope.
              </li>
            )}
          </ul>
          {clients.length > 0 &&
            auth.memberships.some((m) =>
              hasCapability(m.role, m.capabilities, CAPABILITIES.CLIENT_MANAGE)
            ) && (
              <form
                onSubmit={handleCreateClient}
                className="mt-4 flex gap-2 border-t border-slate-100 pt-4"
              >
                <input
                  type="text"
                  required
                  placeholder="New client name"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  className="flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="CODE"
                  value={newClientCode}
                  onChange={(e) => setNewClientCode(e.target.value)}
                  className="w-24 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Create
                </button>
              </form>
            )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Authorized Institutions ({institutions.length})
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {institutions.map((inst) => (
              <li
                key={inst.id}
                className="flex items-center justify-between py-2"
              >
                <div>
                  <span className="font-medium text-slate-900">
                    {inst.name}
                  </span>
                  <span className="ml-2 text-xs text-slate-500">
                    {inst.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">
                    {inst.client?.name}
                  </span>
                  <Link
                    href={`/admin/institutions/${inst.id}/students`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Students &amp; Imports
                  </Link>
                  <Link
                    href={`/admin/institutions/${inst.id}/forms`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Forms
                  </Link>
                  <Link
                    href={`/admin/institutions/${inst.id}/links`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Links &amp; QR
                  </Link>
                  <Link
                    href={`/admin/institutions/${inst.id}/submissions`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Submissions
                  </Link>
                  <Link
                    href={`/admin/institutions/${inst.id}/academic`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Academic
                  </Link>
                  <Link
                    href={`/admin/institutions/${inst.id}/batches`}
                    className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batches
                  </Link>
                </div>
              </li>
            ))}
          </ul>

          {clients.length > 0 && (
            <form
              onSubmit={handleCreateInstitution}
              className="mt-4 space-y-2 border-t border-slate-100 pt-4"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Add Institution
              </h3>
              <select
                value={newInstClientId}
                onChange={(e) => setNewInstClientId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="Institution name"
                  value={newInstName}
                  onChange={(e) => setNewInstName(e.target.value)}
                  className="flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="CODE"
                  value={newInstCode}
                  onChange={(e) => setNewInstCode(e.target.value)}
                  className="w-28 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Create
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Scoped Administrators ({admins.length})
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Scope</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {admins.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-4 font-medium text-slate-900">
                    {a.name}
                  </td>
                  <td className="py-2 pr-4 text-slate-600">{a.email}</td>
                  <td className="py-2 pr-4 text-xs text-slate-600">
                    {a.memberships
                      .map(
                        (m) =>
                          `${m.role} -> ${m.institution?.name ?? m.client?.name ?? m.scopeType
                          }`
                      )
                      .join("; ")}
                  </td>
                  <td className="py-2 pr-4">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${a.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700"
                        : a.status === "SUSPENDED"
                          ? "bg-red-50 text-red-700"
                          : "bg-amber-50 text-amber-700"
                        }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="py-2">
                    {a.id !== auth.userId && a.status !== "INVITED" && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleAdminStatus(
                            a.id,
                            a.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"
                          )
                        }
                        className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {a.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {institutions.length > 0 && (
          <form
            onSubmit={handleInviteAdmin}
            className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4"
          >
            <input
              type="text"
              required
              placeholder="Admin name"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <input
              type="email"
              required
              placeholder="admin@school.local"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <select
              value={inviteInstId}
              onChange={(e) => setInviteInstId(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              {institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Invite Institution Admin
            </button>
          </form>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Account Security (TOTP MFA)
            </h2>
            <p className="text-xs text-slate-500">
              Status:{" "}
              <strong>{mfaEnabled ? "Enabled" : "Not Enabled"}</strong>
            </p>
          </div>
          {mfaEnabled ? (
            <button
              type="button"
              onClick={() => void handleDisableMfa()}
              className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              Suspend TOTP MFA
            </button>
          ) : (
            !mfaSetup && (
              <button
                type="button"
                onClick={() => void handleStartMfa()}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Enable Authenticator MFA
              </button>
            )
          )}
        </div>
        {mfaSetup && (
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4">
            <div
              className="rounded border border-slate-200 bg-white p-2"
              dangerouslySetInnerHTML={{ __html: mfaSetup.qrSvg }}
            />
            <form onSubmit={handleVerifyMfa} className="space-y-2 text-xs">
              <p className="text-slate-600">
                Scan QR in Google Authenticator / Authy or enter key:{" "}
                <span className="font-mono font-semibold">
                  {mfaSetup.secret}
                </span>
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="6-digit code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-sm"
                />
                <button
                  type="submit"
                  className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
                >
                  Verify &amp; Activate
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Audit Events ({auditEvents.length})
          </h2>
          <div className="flex gap-2 text-xs">
            <select
              value={auditOutcomeFilter}
              onChange={(e) => setAuditOutcomeFilter(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            >
              <option value="">All Outcomes</option>
              <option value="SUCCESS">SUCCESS</option>
              <option value="DENIED">DENIED</option>
            </select>
            <input
              type="search"
              placeholder="Filter action..."
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1"
            />
          </div>
        </div>
        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {auditEvents.map((ev) => (
            <li key={ev.id} className="flex items-center justify-between py-2">
              <div>
                <span className="font-mono font-medium text-slate-900">
                  {ev.action}
                </span>
                <span className="ml-2 text-slate-500">
                  ({ev.entityType} · {ev.scopeType})
                </span>
                {ev.actor?.email && (
                  <span className="ml-2 text-slate-600">
                    by {ev.actor.email}
                  </span>
                )}
              </div>
              <span
                className={`rounded px-1.5 py-0.5 font-medium ${
                  ev.outcome === "DENIED"
                    ? "bg-red-50 text-red-700"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {ev.outcome}
              </span>
            </li>
          ))}
        </ul>

        {loginEvents.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Recent Login History ({loginEvents.length})
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {loginEvents.slice(0, 10).map((le) => (
                <li
                  key={le.id}
                  className="flex items-center justify-between py-1.5"
                >
                  <span className="text-slate-700">{le.emailAttempted}</span>
                  <span
                    className={
                      le.success ? "text-emerald-700" : "text-red-700"
                    }
                  >
                    {le.success ? "SUCCESS" : le.reason ?? "FAILED"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

