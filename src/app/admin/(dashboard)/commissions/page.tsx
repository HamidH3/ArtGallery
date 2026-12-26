import { CommissionList } from "@/components/admin/CommissionList";
import { PageHeading } from "@/components/admin/PageHeading";
import { Notice } from "@/components/admin/ui";
import { COMMISSIONS_EMAIL } from "@/content/commissions";
import { getCommissions } from "@/lib/admin-data";
import { isMailConfigured } from "@/lib/mail";
import { isSecretKeyConfigured } from "@/lib/supabase/secret";

export default async function CommissionsPage() {
  const { commissions, missingTable } = await getCommissions();
  const missing = [
    missingTable && "run supabase/migrations/20261218100000_commissions.sql in the Supabase SQL Editor",
    !isSecretKeyConfigured && "add SUPABASE_SECRET_KEY in Vercel",
    !isMailConfigured && "add GMAIL_APP_PASSWORD (or RESEND_API_KEY) in Vercel so requests are emailed to you",
  ].filter(Boolean) as string[];

  return (
    <>
      <PageHeading
        title="Commissions"
        lede={`Requests sent from the Purchase page. Each one is also emailed to ${COMMISSIONS_EMAIL} with its photos; reply from there, then mark it here.`}
      />
      {missing.length ? (
        <div className="mb-8">
          <Notice tone="error">To finish setting up commission requests, {missing.join(", then ")}. The README explains each step.</Notice>
        </div>
      ) : null}
      <CommissionList commissions={commissions} />
    </>
  );
}
