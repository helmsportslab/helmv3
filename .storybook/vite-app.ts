import { existsSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { InlineConfig, Plugin } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../src');
const PREVIEWS = [join(SRC, 'app/clubhouse-preview/'), join(SRC, 'clubhouse/preview/')];

/** App modules that open a connection. Each is swapped for a file in ./stubs with the same exports. */
const SWAPPED: Record<string, string> = {
  [join(SRC, 'lib/supabase/server.ts')]: 'supabase-server.ts',
  [join(SRC, 'lib/supabase/client.ts')]: 'supabase-client.ts',
  [join(SRC, 'lib/supabase/admin.ts')]: 'supabase-admin.ts',
};

/** Packages that only run on a server. Every name they export becomes a do-nothing value. */
const SERVER_PACKAGES = /^(resend|stripe|svix|web-push|posthog-node|posthog-js|jose|deep-email-validator|typescript|ai|@ai-sdk\/.+|@anthropic-ai\/sdk(\/.+)?|@upstash\/.+|@noble\/.+|@supabase\/supabase-js\/tracing|@vercel\/.+)$/;
const SENTRY = /^@sentry\/.+$/;
const EMPTY = '\0sample-empty:';
const FONT = '\0sample-font:';

type LocalFont = { src: string | { path: string; weight?: string; style?: string }[]; variable?: string; weight?: string; style?: string; declarations?: { prop: string; value: string }[] };

/** The code of a module that loads a `next/font/local` font and gives back what the real one gives back. */
function fontModule(folder: string, { src, variable = '', weight, style, declarations = [] }: LocalFont): string {
  const faces = typeof src === 'string' ? [{ path: src, weight, style }] : src;
  const name = `local-${variable.replace(/^-+/, '')}`;
  const extra = declarations.map((d) => `${d.prop}:${d.value};`).join('');
  const css = faces.map((f, i) => `@font-face{font-family:'${name}';src:url(\${f${i}});font-weight:${f.weight ?? '100 900'};font-style:${f.style ?? 'normal'};font-display:swap;${extra}}`).join('');
  return `${faces.map((f, i) => `import f${i} from ${JSON.stringify(`${resolve(folder, f.path)}?url`)};`).join('\n')}
if (!document.getElementById('${name}')) document.head.append(Object.assign(document.createElement('style'), { id: '${name}', textContent: \`${css}.${name}{font-family:'${name}'}.${name}-variable{${variable}:'${name}'}\` }));
export default { className: '${name}', variable: '${name}-variable', style: { fontFamily: "'${name}'" } };`;
}

/** The names a package exports, read from the installed package. */
async function namesOf(id: string): Promise<string[]> {
  const require = createRequire(join(SRC, 'index.ts'));
  const load = async () => (isBuiltin(id) ? import(id) : import(pathToFileURL(require.resolve(id)).href));
  const found = await load().catch(() => ({}));
  const names = new Set([...Object.keys(found), ...Object.keys((found as { default?: object }).default ?? {})]);
  return [...names].filter((n) => n !== 'default' && n !== 'module.exports' && /^[A-Za-z_$][\w$]*$/.test(n) && !['delete', 'in', 'class'].includes(n));
}

/**
 * Lets the app's own pages, server code included, load in a browser with no server behind them. Nothing under src/ is
 * edited: connections go to in-memory sample data, server packages do nothing, and the dev-only preview pages open in
 * a built Storybook too.
 */
function samplePlugin(): Plugin {
  return {
    name: 'helm-storybook-app',
    enforce: 'pre',
    async resolveId(id, importer) {
      // Storybook looks for a local font's files from the wrong folder in a build, and never sees Geist's.
      if (id.includes('font/local/target.css?') && importer) return `${FONT}${JSON.stringify([dirname(importer), JSON.parse(id.slice(id.indexOf('?') + 1)).arguments[0]])}`;
      const geist = /^geist\/font\/(sans|mono)$/.exec(id)?.[1];
      if (geist) return `${FONT}geist-${geist}`;
      if (id === 'server-only' || id === 'client-only') return `${EMPTY}none`;
      if (id === 'next/server') return join(HERE, 'stubs/next-server.ts');
      if (id === 'crypto' || id === 'node:crypto') return join(HERE, 'stubs/crypto.ts');
      if (id === 'async_hooks' || id === 'node:async_hooks') return join(HERE, 'stubs/async-hooks.ts');
      if (/^(node:)?fs(\/promises)?$/.test(id)) return join(HERE, 'stubs/fs.ts');
      if (id === 'path' || id === 'node:path') return join(HERE, 'stubs/path.ts');
      if ((id === 'react/jsx-runtime' || id === 'react/jsx-dev-runtime') && importer?.startsWith(SRC)) return join(HERE, 'lib/jsx-runtime.mjs');
      if (importer?.startsWith(SRC) && (SENTRY.test(id) || SERVER_PACKAGES.test(id) || isBuiltin(id))) return EMPTY + id;
      return null;
    },
    async load(id) {
      if (id.startsWith(EMPTY)) {
        const name = id.slice(EMPTY.length);
        if (name === 'none') return 'export {}';
        const kind = SENTRY.test(name) ? 'passthrough' : 'nothing';
        const names = await namesOf(name);
        return `import { ${kind} } from ${JSON.stringify(join(HERE, 'stubs/nothing.ts'))};\nexport default ${kind};\n${names.map((n) => `const _${n} = ${kind}; export { _${n} as ${n} };`).join('\n')}`;
      }
      if (id.startsWith(`${FONT}geist-`)) {
        const kind = id.endsWith('sans') ? 'Sans' : 'Mono';
        const file = `node_modules/geist/dist/fonts/geist-${kind.toLowerCase()}/Geist${kind === 'Mono' ? 'Mono' : ''}-Variable.woff2`;
        return `${fontModule(resolve(HERE, '..'), { src: file, variable: `--font-geist-${kind.toLowerCase()}` }).replace('export default', 'const font =')}\nexport { font as Geist${kind} };`;
      }
      if (id.startsWith(FONT)) return fontModule(...(JSON.parse(id.slice(FONT.length)) as [string, LocalFont]));
      const swap = SWAPPED[id.split('?')[0] ?? ''];
      if (swap) return `export * from ${JSON.stringify(join(HERE, 'stubs', swap))};`;
      return null;
    },
    transform(code, id) {
      if (!PREVIEWS.some((dir) => id.startsWith(dir))) return null;
      // These pages answer "not found" in a production build, which a built Storybook is.
      return code.replaceAll("process.env.NODE_ENV === 'production'", 'false');
    },
  };
}

export function appInTheBrowser(config: InlineConfig): InlineConfig {
  for (const file of Object.keys(SWAPPED)) if (!existsSync(file)) throw new Error(`Storybook swaps ${file}, which is gone. Update .storybook/vite-app.ts.`);
  return {
    ...config,
    // The admin "view as" banner only trusts a signed cookie. This is the made-up key the stories sign theirs with.
    define: { ...config.define, 'process.env.ADMIN_IMPERSONATION_SECRET': '"sample"' },
    plugins: [samplePlugin(), ...(config.plugins ?? [])],
    build: { ...config.build, target: 'esnext', sourcemap: false, chunkSizeWarningLimit: 20_000, reportCompressedSize: false },
  };
}
