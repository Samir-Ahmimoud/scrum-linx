import { GrillWorkspace } from '@/components/GrillWorkspace';
import type { GrillMode } from '@/types/scrum';

export const dynamic = 'force-dynamic';

interface GrillPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}

export default async function ProjectGrillPage({
  params,
  searchParams,
}: GrillPageProps) {
  const { id } = await params;
  const resolvedSearch = await searchParams;
  const initialMode: GrillMode =
    resolvedSearch.mode === 'exhaustive' ? 'exhaustive' : 'fast';

  return <GrillWorkspace projectId={id} initialMode={initialMode} />;
}
