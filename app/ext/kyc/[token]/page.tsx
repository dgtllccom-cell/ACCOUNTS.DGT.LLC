import { KycSelfServiceClient } from "./kyc-self-service-client";

export const dynamic = "force-dynamic";

export default async function KycPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <KycSelfServiceClient token={token} />;
}
