import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '../../web');
const webSrc = path.join(webDir, 'src');

function readAllFiles(dir: string): string {
  if (!fs.existsSync(dir)) return '';
  let out = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out += readAllFiles(full);
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out += `\n// === ${full} ===\n` + fs.readFileSync(full, 'utf8');
  }
  return out;
}

describe('T20 — Senior Frontend Design System & Bespoke SVG Craft Overhaul', () => {
  it('loads non-generic typography, defines semantic design tokens, and uses zero em dashes', () => {
    const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
    expect(html).toMatch(/Bricolage[+ ]Grotesque/);
    expect(html).toMatch(/DM[+ ]Sans/);
    expect(html).toMatch(/IBM[+ ]Plex[+ ]Mono/);
    expect(html).not.toContain('—');

    const css = fs.readFileSync(path.join(webSrc, 'index.css'), 'utf8');
    expect(css).toContain('@theme');

    const allWebCode = readAllFiles(webSrc);
    expect(allWebCode, 'Found em dash in apps/web/src').not.toContain('—');
  });

  it('ships bespoke BrandSvg artwork components and uses them across Navbar, Discovery, and States', () => {
    const svgFile = path.join(webSrc, 'components/BrandSvg.tsx');
    expect(fs.existsSync(svgFile)).toBe(true);
    const svgCode = fs.readFileSync(svgFile, 'utf8');
    expect(svgCode).toContain('HandyLinkLogo');
    expect(svgCode).toContain('CategoryIllustration');
    expect(svgCode).toContain('CategoryIcon');
    expect(svgCode).toContain('EscrowShieldSvg');
    expect(svgCode).toContain('VerifiedProSealSvg');
    expect(svgCode).toContain('HeroCraftSceneSvg');
    expect(svgCode).toContain('EmptyIllustrationSvg');
    expect(svgCode).toContain('<svg');

    const navbar = fs.readFileSync(path.join(webSrc, 'components/Navbar.tsx'), 'utf8');
    expect(navbar).toContain('HandyLinkLogo');

    const discovery = readAllFiles(path.join(webSrc, 'features/discovery'));
    expect(discovery).toContain('CategoryIllustration');
    expect(discovery).toContain('CategoryIcon');
  });

  it('eliminates the generic indigo- Tailwind AI template palette across the entire frontend', () => {
    const dirs = [
      path.join(webSrc, 'components'),
      path.join(webSrc, 'features/discovery'),
      path.join(webSrc, 'features/auth'),
      path.join(webSrc, 'features/legal'),
      path.join(webSrc, 'features/booking'),
      path.join(webSrc, 'features/customer'),
      path.join(webSrc, 'features/provider'),
      path.join(webSrc, 'features/admin'),
    ];
    for (const dir of dirs) {
      const code = readAllFiles(dir);
      expect(code, `Found leftover indigo-* class in ${dir}`).not.toMatch(/\bindigo-\d{2,3}\b/);
    }
  });
});
