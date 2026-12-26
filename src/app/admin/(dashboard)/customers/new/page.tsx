import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeading } from "@/components/admin/PageHeading";
import { PastOrderForm } from "@/components/admin/PastOrderForm";

export default function NewPastOrderPage() {
  return (
    <>
      <Link href="/admin/customers" className="admin-link mb-6 inline-flex items-center gap-2 text-[0.98rem]">
        <ArrowLeft size={15} strokeWidth={1.6} aria-hidden /> All customers
      </Link>
      <PageHeading
        title="Record a past order"
        lede="Add an order that was paid outside the website, so the customer and their invoice sit here with everyone else's. Nothing is emailed to the customer."
      />
      <PastOrderForm />
    </>
  );
}
