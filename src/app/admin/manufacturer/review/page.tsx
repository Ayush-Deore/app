import { redirect } from "next/navigation";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES, hasCapability } from "@/lib/auth/capabilities";
import { ManufacturerReviewWorkspace } from "@/components/ManufacturerReviewWorkspace";

export default async function ManufacturerReviewPage() {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");

  const canReview = auth.memberships.some((m) =>
    hasCapability(
      m.role,
      m.capabilities,
      CAPABILITIES.SUBMISSION_APPROVE_MANUFACTURER
    )
  );
  if (!canReview) redirect("/admin");

  return <ManufacturerReviewWorkspace />;
}
