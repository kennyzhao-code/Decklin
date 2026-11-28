import { NotesSurface } from "@/components/surfaces/notes-surface";

interface NotesPageProps {
  params: { sessionId: string };
}

export default function NotesPage({ params }: NotesPageProps) {
  return <NotesSurface sessionId={params.sessionId} />;
}
