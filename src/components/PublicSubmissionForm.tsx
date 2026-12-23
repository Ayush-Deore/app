"use client";

import { FormEvent, useEffect, useState } from "react";
import type { FormFieldDefinition } from "@/lib/forms/schema";

interface PublicFormPayload {
  link: {
    label: string;
    linkType: "INDIVIDUAL" | "GROUP";
    expiresAt: string;
    isCorrection?: boolean;
  };
  correction?: {
    submissionId: string;
    previousRevisionNumber: number;
    comments: string | null;
    flaggedFields: string[];
  } | null;
  institution: {
    id: string;
    name: string;
    code: string;
  };
  form: {
    assignmentName: string;
    assignmentVersionNumber: number;
    templateName: string;
    templateVersionNumber: number;
    fields: FormFieldDefinition[];
  };
  prefillAnswers: Record<string, string>;
}

export function PublicSubmissionForm({ token }: { token: string }) {
  const [payload, setPayload] = useState<PublicFormPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>(
    {}
  );
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"loading" | "form" | "review" | "done" | "error">("loading");
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    submissionId: string;
    revisionNumber: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(
          `/api/public/submissions/${encodeURIComponent(token)}`
        );
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setFatalError(data.error ?? "This submission link is unavailable.");
          setStep("error");
          return;
        }
        setPayload(data as PublicFormPayload);
        setAnswers(data.prefillAnswers ?? {});
        setStep("form");
      } catch {
        if (!active) return;
        setFatalError("Unable to load form. Please try again.");
        setStep("error");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  async function handlePhotoUpload(fieldKey: string, file: File | null) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFieldErrors((prev) => ({
        ...prev,
        [fieldKey]: "Photo exceeds maximum size of 2 MB",
      }));
      return;
    }
    setUploadingField(fieldKey);
    setFieldErrors((prev) => ({ ...prev, [fieldKey]: "" }));
    try {
      const fd = new FormData();
      fd.append("fieldKey", fieldKey);
      fd.append("file", file);
      const res = await fetch(
        `/api/public/submissions/${encodeURIComponent(token)}/media`,
        { method: "POST", body: fd }
      );
      const data = await res.json();
      if (!res.ok) {
        setFieldErrors((prev) => ({
          ...prev,
          [fieldKey]: data.error ?? "Upload failed",
        }));
        return;
      }
      setAnswers((prev) => ({ ...prev, [fieldKey]: data.media.id }));
      setPhotoPreviews((prev) => ({
        ...prev,
        [fieldKey]: URL.createObjectURL(file),
      }));
    } catch {
      setFieldErrors((prev) => ({
        ...prev,
        [fieldKey]: "Network error uploading photo",
      }));
    } finally {
      setUploadingField(null);
    }
  }

  function handleContinueToReview(e: FormEvent) {
    e.preventDefault();
    if (!payload) return;
    const errs: Record<string, string> = {};
    for (const f of payload.form.fields) {
      if (!f.visible || !f.required) continue;
      const val = answers[f.key];
      if (f.type === "checkbox") {
        if (val !== true) errs[f.key] = `${f.label} must be checked`;
      } else if (val === undefined || val === null || String(val).trim() === "") {
        errs[f.key] = `${f.label} is required`;
      }
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length === 0) {
      setStep("review");
    }
  }

  async function handleFinalSubmit() {
    setSubmitting(true);
    setFatalError(null);
    try {
      const res = await fetch(
        `/api/public/submissions/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
          setStep("form");
          return;
        }
        setFatalError(data.error ?? "Submission failed");
        return;
      }
      setReceipt({
        submissionId: data.submissionId,
        revisionNumber: data.revisionNumber,
      });
      setStep("done");
    } catch {
      setFatalError("Network error while submitting.");
    } finally {
      setSubmitting(false);
    }
  }

  if (step === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <p className="text-sm text-slate-600">Loading submission form...</p>
      </main>
    );
  }

  if (step === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">
            Link Unavailable
          </h1>
          <p className="mt-2 text-sm text-red-700">{fatalError}</p>
        </div>
      </main>
    );
  }

  if (step === "done" && receipt && payload) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-emerald-800">
            Submission Received
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Thank you. Your response for{" "}
            <span className="font-medium">{payload.institution.name}</span> has
            been recorded.
          </p>
          <div className="mt-4 rounded bg-slate-50 p-3 font-mono text-xs text-slate-700">
            Ref: {receipt.submissionId} (rev {receipt.revisionNumber})
          </div>
        </div>
      </main>
    );
  }

  if (!payload) return null;

  const visibleFields = payload.form.fields.filter((f) => f.visible);

  return (
    <main className="mx-auto min-h-screen max-w-lg p-4 sm:py-8">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <header className="border-b border-slate-100 pb-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {payload.institution.name}
          </p>
          <h1 className="mt-1 text-lg font-semibold text-slate-900">
            {payload.form.assignmentName}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {payload.link.label} · {payload.form.templateName} v
            {payload.form.templateVersionNumber}
          </p>
        </header>

        {payload.correction && (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p className="font-semibold">
              Correction Requested (updating revision #
              {payload.correction.previousRevisionNumber})
            </p>
            {payload.correction.comments && (
              <p className="mt-1">{payload.correction.comments}</p>
            )}
          </div>
        )}

        {fatalError && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {fatalError}
          </div>
        )}

        {step === "form" ? (
          <form onSubmit={handleContinueToReview} className="mt-4 space-y-4">
            {visibleFields.map((field) => {
              const err = fieldErrors[field.key];
              const val = answers[field.key];

              return (
                <div key={field.key}>
                  <label className="block text-sm font-medium text-slate-800">
                    {field.label}
                    {field.required && (
                      <span className="ml-1 text-red-600">*</span>
                    )}
                  </label>

                  {field.type === "text" && (
                    <input
                      type="text"
                      value={String(val ?? "")}
                      onChange={(e) =>
                        setAnswers((p) => ({ ...p, [field.key]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}

                  {field.type === "number" && (
                    <input
                      type="number"
                      value={String(val ?? "")}
                      onChange={(e) =>
                        setAnswers((p) => ({
                          ...p,
                          [field.key]: e.target.value === "" ? "" : Number(e.target.value),
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}

                  {field.type === "date" && (
                    <input
                      type="date"
                      value={String(val ?? "")}
                      onChange={(e) =>
                        setAnswers((p) => ({ ...p, [field.key]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}

                  {field.type === "textarea" && (
                    <textarea
                      rows={3}
                      value={String(val ?? "")}
                      onChange={(e) =>
                        setAnswers((p) => ({ ...p, [field.key]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}

                  {field.type === "dropdown" && (
                    <select
                      value={String(val ?? "")}
                      onChange={(e) =>
                        setAnswers((p) => ({ ...p, [field.key]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Select...</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}

                  {field.type === "radio" && (
                    <div className="mt-1 space-y-1">
                      {(field.options ?? []).map((opt) => (
                        <label
                          key={opt}
                          className="flex items-center gap-2 text-sm text-slate-700"
                        >
                          <input
                            type="radio"
                            name={field.key}
                            checked={val === opt}
                            onChange={() =>
                              setAnswers((p) => ({ ...p, [field.key]: opt }))
                            }
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  )}

                  {field.type === "checkbox" && (
                    <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={val === true}
                        onChange={(e) =>
                          setAnswers((p) => ({
                            ...p,
                            [field.key]: e.target.checked,
                          }))
                        }
                      />
                      Confirm
                    </label>
                  )}

                  {field.type === "image" && (
                    <div className="mt-1 space-y-2">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingField === field.key}
                        onChange={(e) =>
                          void handlePhotoUpload(
                            field.key,
                            e.target.files?.[0] ?? null
                          )
                        }
                        className="block w-full text-xs text-slate-700"
                      />
                      <p className="text-xs text-slate-500">
                        JPEG, PNG, or WebP · Max 2 MB
                      </p>
                      {uploadingField === field.key && (
                        <p className="text-xs text-slate-600">Uploading...</p>
                      )}
                      {photoPreviews[field.key] && (
                        <img
                          src={photoPreviews[field.key]}
                          alt={`${field.label} preview`}
                          className="h-28 w-24 rounded border border-slate-200 object-cover"
                        />
                      )}
                    </div>
                  )}

                  {err && (
                    <p className="mt-1 text-xs text-red-600">{err}</p>
                  )}
                </div>
              );
            })}

            <button
              type="submit"
              disabled={uploadingField !== null}
              className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Review Before Submit
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Review Your Submission
            </h2>
            <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {visibleFields.map((field) => (
                <div key={field.key} className="flex items-start justify-between gap-3 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    {field.label}
                  </dt>
                  <dd className="text-right text-slate-900">
                    {field.type === "image" ? (
                      photoPreviews[field.key] ? (
                        <img
                          src={photoPreviews[field.key]}
                          alt={field.label}
                          className="h-16 w-14 rounded border border-slate-200 object-cover"
                        />
                      ) : (
                        "—"
                      )
                    ) : field.type === "checkbox" ? (
                      answers[field.key] === true ? "Yes" : "No"
                    ) : (
                      String(answers[field.key] ?? "—")
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep("form")}
                className="flex-1 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinalSubmit()}
                className="flex-1 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Confirm & Submit"}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

