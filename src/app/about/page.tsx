import {
  ArrowLeft,
  ClipboardList,
  Palette,
  Server,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Equipo Agéntico',
  description:
    'Los cinco roles agénticos de scrum-linx: Product Owner, dev-core, dev-ui, qa-verifier y scrum-master, con sus límites de trabajo.',
};

const TEAM = [
  {
    role: 'Product Owner',
    detail: 'Coordinator',
    icon: ClipboardList,
    summary:
      'Coordina el backlog vivo, define épicas, historias, tareas y Story Points, ejecuta el descubrimiento grill-me y valida cada checkpoint del sprint.',
  },
  {
    role: 'dev-core',
    detail: 'Backend',
    icon: Server,
    summary:
      'Backend, tipos compartidos, esquema y migraciones SQLite, motores de IA y ML, APIs REST y archivos de infraestructura y contenedores.',
  },
  {
    role: 'dev-ui',
    detail: 'Diseño y UX',
    icon: Palette,
    summary:
      'Sistema de diseño, componentes, páginas, UX y movimiento, y estado de cliente conectado estrictamente a los tipos y APIs existentes.',
  },
  {
    role: 'qa-verifier',
    detail: 'Calidad',
    icon: ShieldCheck,
    summary:
      'Pruebas unitarias y de integración, comprobaciones estáticas de typecheck, lint y build, y smoke tests aislados con base de datos temporal.',
  },
  {
    role: 'scrum-master',
    detail: 'Auditoría',
    icon: Timer,
    summary:
      'Auditoría en solo lectura sobre código y pruebas; escribe únicamente en agile/ para revisar límites de rol, DoD y retrospectivas.',
  },
];

export default function AboutPage() {
  return (
    <div className="space-y-6">
      <section className="brutal-card-lg bg-[var(--accent-violet)] p-5 text-[#0D0D0D] sm:p-6">
        <span className="brutal-badge bg-[#0D0D0D] text-[#C084FC]">
          US-TEAM · EQUIPO AGÉNTICO
        </span>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
          Cinco roles, un mismo flujo Scrum
        </h1>
        <p className="mt-1 max-w-3xl text-sm font-medium text-[#0D0D0D]/90">
          scrum-linx se construye con un equipo agéntico de cinco roles con
          límites estrictos de escritura sobre el código, las pruebas y los
          artefactos ágiles.
        </p>
      </section>

      <figure className="brutal-card-lg overflow-hidden p-0">
        <Image
          src="/images/scrum-linx-team.png"
          alt="Ilustración del equipo agéntico de scrum-linx: cinco personas en una oficina junto a un tablero Kanban, un cronómetro, una tableta de diseño con muestras de color y una lupa con marcas de verificación."
          width={1376}
          height={768}
          sizes="(max-width: 640px) 100vw, 1024px"
          className="h-auto w-full border-b-[3px] border-[var(--border-color)]"
        />
        <figcaption className="p-4 font-mono text-xs font-bold uppercase brutal-text-muted">
          Equipo agéntico de scrum-linx · ilustración generada para este
          proyecto
        </figcaption>
      </figure>

      <section aria-label="Roles del equipo" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEAM.map((member) => {
          const Icon = member.icon;
          return (
            <article key={member.role} className="brutal-card p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                  <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
                  {member.detail}
                </span>
              </div>
              <h2 className="mt-3 font-mono text-lg font-extrabold">
                {member.role}
              </h2>
              <p className="mt-1.5 text-sm brutal-text-muted">
                {member.summary}
              </p>
            </article>
          );
        })}
      </section>

      <section className="brutal-card bg-[var(--bg-surface-muted)] p-5">
        <h2 className="font-mono text-sm font-extrabold uppercase">
          Response Time Promise
        </h2>
        <p className="mt-2 max-w-3xl text-sm brutal-text-muted">
          El tiempo que tarda cada petición depende del proveedor y del modelo
          que la atiende, además de la operación del proyecto. No se fija ningún
          acuerdo de nivel de servicio (SLA): cada entrega se da por buena cuando
          está verificada, y cualquier compromiso de fecha lo decide la persona
          responsable del proyecto.
        </p>
      </section>

      <div>
        <Link href="/" className="brutal-btn brutal-btn-secondary text-sm">
          <ArrowLeft className="h-4 w-4" />
          <span>Volver al Dashboard</span>
        </Link>
      </div>
    </div>
  );
}
