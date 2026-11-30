import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const APP = path.join(ROOT, 'src/app');

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

const ROUTE_FILES = [
  'src/app/page.tsx',
  'src/app/kanban/page.tsx',
  'src/app/schedule/layout.tsx',
  'src/app/daily/layout.tsx',
  'src/app/settings/layout.tsx',
  'src/app/integrations/layout.tsx',
  'src/app/projects/new/layout.tsx',
  'src/app/projects/[id]/grill/layout.tsx',
  'src/app/about/page.tsx',
];

function routeExists(href: string): boolean {
  const clean = href.split('?')[0].split('#')[0];
  if (clean === '/') return existsSync(path.join(APP, 'page.tsx'));
  let dir = APP;
  for (const segment of clean.split('/').filter(Boolean)) {
    const direct = path.join(dir, segment);
    if (existsSync(direct) && statSync(direct).isDirectory()) {
      dir = direct;
      continue;
    }
    const dynamic = readdirSync(dir).find(
      (entry) =>
        entry.startsWith('[') && statSync(path.join(dir, entry)).isDirectory()
    );
    if (!dynamic) return false;
    dir = path.join(dir, dynamic);
  }
  return existsSync(path.join(dir, 'page.tsx'));
}

describe('identidad y metadatos de rutas', () => {
  it('publica la foto del equipo con un alt descriptivo', () => {
    const photo = path.join(ROOT, 'public/images/scrum-linx-team.png');
    expect(existsSync(photo)).toBe(true);
    expect(statSync(photo).size).toBeGreaterThan(0);

    const about = read('src/app/about/page.tsx');
    expect(about).toContain('/images/scrum-linx-team.png');
    const alt = about.match(/alt="([^"]+)"/)?.[1] ?? '';
    expect(alt.length).toBeGreaterThan(40);
  });

  it('declara title y description únicos por ruta', () => {
    const titles: string[] = [];
    const descriptions: string[] = [];
    for (const file of ROUTE_FILES) {
      const source = read(file);
      expect(source).toContain('export const metadata');
      const title = source.match(/title:\s*'([^']+)'/)?.[1];
      const description = source.match(/description:\s*'([^']+)'/)?.[1];
      expect(title, file).toBeTruthy();
      expect(description, file).toBeTruthy();
      titles.push(title as string);
      descriptions.push(description as string);
    }
    expect(new Set(titles).size).toBe(ROUTE_FILES.length);
    expect(new Set(descriptions).size).toBe(ROUTE_FILES.length);
  });

  it('mantiene enlaces de navegación apuntando a rutas reales', () => {
    const shell = read('src/components/AppShell.tsx');
    const hrefs = Array.from(shell.matchAll(/"(\/[^"]*)"/g)).map(
      (match) => match[1]
    );
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(routeExists(href), href).toBe(true);
    }
  });

  it('expone breadcrumbs accesibles y un 404 propio', () => {
    const breadcrumbs = read('src/components/Breadcrumbs.tsx');
    expect(breadcrumbs).toContain('aria-label="Ruta de navegación"');
    expect(breadcrumbs).toContain('aria-current');

    const notFound = read('src/app/not-found.tsx');
    expect(notFound).toContain('href="/"');
    expect(notFound).toContain('404');
  });

  it('bloquea el rastreo para no publicar datos privados', () => {
    const robots = read('src/app/robots.ts');
    expect(robots).toContain("disallow: '/'");
    expect(robots).not.toContain('sitemap');
  });

  it('conserva el foco del configurador de columnas con claves uid estables', () => {
    const customizer = read('src/components/KanbanColumnCustomizer.tsx');
    expect(customizer).toContain('key={col.uid}');
    expect(customizer).toContain('key={child.uid}');
    expect(customizer).not.toContain('key={idx}');
    expect(customizer).toContain('groupCanonical(typeof next === \'function\' ? next(prev) : next)');
    expect(customizer).toContain('uid: newUid()');
  });
});
