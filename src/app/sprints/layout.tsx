import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Sprints',
  description:
    'Planificación y ciclo de vida del sprint global: borrador, activación con capacidad semanal y cierre con rollover, reporte y retrospectiva.',
};

export default function SprintsLayout({ children }: { children: ReactNode }) {
  return children;
}
