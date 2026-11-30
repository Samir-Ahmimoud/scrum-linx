import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Conectores MCP',
  description:
    'Registro modular de conectores MCP con descubrimiento de tools, prueba de conexión e importación segura de ítems al Kanban.',
};

export default function IntegrationsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
