import { ArrowLeft, Compass } from 'lucide-react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="brutal-card-lg bg-[var(--accent-yellow)] p-6 text-[#0D0D0D] sm:p-10">
      <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
        ERROR 404 · RUTA NO ENCONTRADA
      </span>
      <h1 className="mt-3 text-2xl font-extrabold sm:text-4xl">
        Esta ruta no existe en scrum-linx
      </h1>
      <p className="mt-2 max-w-xl text-sm font-medium text-[#0D0D0D]/85 sm:text-base">
        La dirección que has abierto no corresponde a ninguna vista de la
        aplicación. Tus proyectos, tareas y horarios siguen intactos en la base
        de datos local.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          href="/"
          className="brutal-btn bg-[#FFFFFF] text-sm text-[#0D0D0D]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Volver al Dashboard</span>
        </Link>
        <Link
          href="/projects/new"
          className="brutal-btn bg-[#00E5FF] text-sm text-[#0D0D0D]"
        >
          <Compass className="h-4 w-4" />
          <span>Crear un proyecto</span>
        </Link>
      </div>
    </div>
  );
}
