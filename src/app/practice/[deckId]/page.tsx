import { redirect } from "next/navigation";

// Practice was merged into Present (live editing with a Live edits sidebar). Old links still work.
export default function PracticeDeckPage({ params }: { params: { deckId: string } }) {
  redirect(`/present/${params.deckId}`);
}
