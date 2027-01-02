import type { Metadata } from "next";
import { Notebook } from "@/components/admin/Notebook";
import { PageHeading } from "@/components/admin/PageHeading";
import { Notice } from "@/components/admin/ui";
import { getNotes } from "@/lib/admin-data";

export const metadata: Metadata = { title: "Notes" };

export default async function NotesPage() {
  const { notes, missingTable } = await getNotes();
  if (missingTable) {
    return (
      <>
        <PageHeading title="Notes" />
        <Notice tone="error">
          Notes aren&rsquo;t set up in the database yet. In Supabase, open the SQL Editor and run supabase/migrations/20270102100000_notes.sql, then refresh this page.
        </Notice>
      </>
    );
  }
  return <Notebook initial={notes} />;
}
