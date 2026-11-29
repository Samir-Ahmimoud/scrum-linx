import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';
import { KanbanBoardClient } from '@/components/KanbanBoardClient';

export const dynamic = 'force-dynamic';

export default function KanbanPage() {
  return (
    <Suspense
      fallback={
        <div className="brutal-card flex items-center gap-3 p-6">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="font-mono text-sm font-bold">
            Cargando tablero Kanban WIP...
          </span>
        </div>
      }
    >
      <KanbanBoardClient />
    </Suspense>
  );
}
