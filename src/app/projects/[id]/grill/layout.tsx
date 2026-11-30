import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'PO Grill-Me',
  description:
    'Entrevista del Agente Product Owner por rondas para convertir la idea del proyecto en épicas, historias y tareas listas para el Kanban.',
};

export default function GrillLayout({ children }: { children: ReactNode }) {
  return children;
}
