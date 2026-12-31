import { PublicClientReview } from "@/components/review/PublicClientReview";

export default async function ClientReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicClientReview token={token} />;
}
