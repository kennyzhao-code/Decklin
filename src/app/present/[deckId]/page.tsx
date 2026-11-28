import { PresentSurface } from "@/components/surfaces/present-surface";

export default function PresentDeckPage({
  params,
}: {
  params: { deckId: string };
}) {
  return <PresentSurface deckId={params.deckId} />;
}
