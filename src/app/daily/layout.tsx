import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Daily SM',
  description:
    'Check-in ágil con timebox de 15 minutos, diagnóstico del Scrum Master y acciones propuestas aprobables en un clic.',
};

export default function DailyLayout({ children }: { children: ReactNode }) {
  return children;
}
