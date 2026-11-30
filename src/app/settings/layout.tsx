import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Configuración IA',
  description:
    'Conexión con Ollama o LM Studio, selección de modelo grande y rápido, límite WIP por defecto y métricas Fast ML locales.',
};

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return children;
}
