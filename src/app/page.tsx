import { DashboardClient } from '@/components/DashboardClient';
import {
  getWipSummary,
  listMcpConnectors,
  listProjects,
} from '@/lib/db/repositories';

export const dynamic = 'force-dynamic';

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
