import { PracticeSurface } from "@/components/surfaces/practice-surface";

export default function PracticeDeckPage({
  params,
}: {
  params: { deckId: string };
}) {
  return <PracticeSurface deckId={params.deckId} />;
}
