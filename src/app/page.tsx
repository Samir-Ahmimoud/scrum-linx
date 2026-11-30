import type { Metadata } from 'next';
import { DashboardClient } from '@/components/DashboardClient';
import {
  getWipSummary,
  listMcpConnectors,
  listProjects,
} from '@/lib/db/repositories';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard',
  description:
    'Panel de mando con proyectos activos, límite WIP global, Story Points completados y estado de los conectores MCP.',
};

export default function HomePage() {
  const projects = listProjects();
  const wipSummary = getWipSummary();
  const connectors = listMcpConnectors();

  return (
    <DashboardClient
      initialProjects={projects}
      initialWipSummary={wipSummary}
      initialConnectors={connectors}
    />
  );
}
