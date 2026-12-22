import { PublicSubmissionForm } from "@/components/PublicSubmissionForm";

export default async function PublicSubmitPage(context: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await context.params;
  return <PublicSubmissionForm token={token} />;
}

