import { WorkbenchSurface } from "@/components/surfaces/workbench-surface";

export default function StudioDeckPage({
  params,
}: {
  params: { deckId: string };
}) {
  return <WorkbenchSurface deckId={params.deckId} />;
}
