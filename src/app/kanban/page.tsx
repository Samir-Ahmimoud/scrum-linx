import { Loader2 } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { KanbanBoardClient } from '@/components/KanbanBoardClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kanban WIP',
  description:
    'Tablero Kanban a pantalla completa con columnas canónicas, límite WIP estricto y arrastre accesible por proyecto.',
};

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
