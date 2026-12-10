// E39-06 spike. The default is the VideoQ / ADR-031 stack: @vitejs/plugin-react-swc and Tailwind through
// @tailwindcss/postcss (postcss.config.mjs). Measurement switches (environment variables, all optional):
//   CSS_VARIANT=contract|wrong|bundle  which CSS entry `src/entry.css` resolves to (default contract)
//   TW=vite                            use @tailwindcss/vite instead of PostCSS (comparison only)
//   SOURCE_CONDITION=1                 add the forbidden `source` condition (contract F10) to resolve.conditions
//   OUT=<dir>                          build output directory (default dist)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react-swc';
import { defaultClientConditions, defineConfig, type PluginOption } from 'vite';

const variant = process.env.CSS_VARIANT ?? 'contract';
const cssFile = { contract: 'index.css', wrong: 'index.wrong.css', bundle: 'index.bundle.css' }[variant];
if (!cssFile) throw new Error(`unknown CSS_VARIANT ${variant}`);
const useTailwindVite = process.env.TW === 'vite';

// RESOLVE_LOG=<file>: write the @astryxdesign/core module paths that reached the bundle (dist or src).
function resolveLog(file: string): PluginOption {
  const seen = new Set<string>();
  return {
    name: 'e39-06-resolve-log',
    transform(_code, id) {
      const m = /@astryxdesign\/core\/(.*)$/.exec(id.split('?')[0] ?? '');
      if (m?.[1]) seen.add(m[1]);
      return null;
    },
    buildEnd() {
      writeFileSync(file, JSON.stringify([...seen].sort(), null, 1));
    },
  };
}

export default defineConfig(async () => {
  const plugins: PluginOption[] = [react()];
  if (process.env.RESOLVE_LOG) plugins.push(resolveLog(process.env.RESOLVE_LOG));
  if (useTailwindVite) {
    const tailwind = (await import('@tailwindcss/vite')).default;
    plugins.push(tailwind());
  }
  return {
    plugins,
    // With TW=vite the PostCSS plugin must be off, or Tailwind would run twice.
    css: useTailwindVite ? { postcss: { plugins: [] } } : undefined,
    resolve: {
      alias: [
        {
          find: /^(?:\.\.\/src|\.)\/entry\.css$/,
          replacement: fileURLToPath(new URL(`./src/${cssFile}`, import.meta.url)),
        },
      ],
      ...(process.env.SOURCE_CONDITION === '1'
        ? { conditions: ['source', ...defaultClientConditions] }
        : {}),
    },
    build: { outDir: process.env.OUT ?? 'dist', emptyOutDir: true, manifest: true, cssMinify: process.env.CSS_MINIFY !== '0' },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' },
  };
});
