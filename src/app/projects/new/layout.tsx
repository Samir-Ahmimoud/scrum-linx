import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Nuevo Proyecto',
  description:
    'Ingesta de una idea y documentos .md, .txt o .pdf para que el Agente Product Owner construya el backlog del proyecto.',
};

export default function NewProjectLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
