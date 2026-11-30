import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Horarios y Vida',
  description:
    'Calendario semanal de siete columnas para pintar bloques vitales, seleccionar varios días y recortar franjas sin tocar el resto.',
};

export default function ScheduleLayout({ children }: { children: ReactNode }) {
  return children;
}
