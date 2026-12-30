import Link from "next/link";
import { CommissionList } from "@/components/admin/CommissionList";
import { PageHeading } from "@/components/admin/PageHeading";
import { Notice } from "@/components/admin/ui";
import { COMMISSIONS_EMAIL } from "@/content/commissions";
import { getCommissions } from "@/lib/admin-data";
import { isMailConfigured } from "@/lib/mail";
import { isSecretKeyConfigured } from "@/lib/supabase/secret";

export default async function CommissionsPage({ searchParams }: PageProps<"/admin/commissions">) {
  const { added } = await searchParams;
  const addedRef = typeof added === "string" && /^HH-\d{4}-[A-Z0-9]{4}$/.test(added) ? added : null;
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
        lede={`Requests sent from the Purchase page, which are also emailed to ${COMMISSIONS_EMAIL} with their photos, and ones you add yourself from TikTok or elsewhere.`}
        actions={
          <Link href="/admin/commissions/new" className="admin-button admin-button-primary">
            Add a commission
          </Link>
        }
      />
      {addedRef ? (
        <div className="mb-8">
          <Notice tone="success">Commission {addedRef} added.</Notice>
        </div>
      ) : null}
      {missing.length ? (
        <div className="mb-8">
          <Notice tone="error">To finish setting up commission requests, {missing.join(", then ")}. The README explains each step.</Notice>
        </div>
      ) : null}
      <CommissionList commissions={commissions} />
    </>
  );
}
