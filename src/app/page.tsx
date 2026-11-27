import {
  getStorageBackend,
  queryPayments,
  queryWebhookLogs,
} from "@/lib/db";
import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ payments, total, summary }, logs] = await Promise.all([
    queryPayments({
      includeTest: true,
      limit: 200,
      offset: 0,
    }),
    queryWebhookLogs(50),
  ]);

  return (
    <DashboardClient
      initialPayments={payments}
      initialTotal={total}
      initialSummary={summary}
      initialLogs={logs}
      secretConfigured={Boolean(process.env.WEBHOOK_SECRET?.trim())}
      storageBackend={getStorageBackend()}
    />
  );
}
