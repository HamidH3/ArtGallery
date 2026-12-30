import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AddCommissionForm } from "@/components/admin/AddCommissionForm";
import { PageHeading } from "@/components/admin/PageHeading";

export default function NewCommissionPage() {
  return (
    <>
      <Link href="/admin/commissions" className="admin-link mb-6 inline-flex items-center gap-2 text-[0.98rem]">
        <ArrowLeft size={15} strokeWidth={1.6} aria-hidden /> All commissions
      </Link>
      <PageHeading
        title="Add a commission"
        lede="For someone who got in touch on TikTok, in person or anywhere other than the website. It gets a reference number like the others. Nothing is emailed."
      />
      <AddCommissionForm />
    </>
  );
}
