import { fileURLToPath } from 'node:url';
import { defineMain } from '@storybook/nextjs-vite/node';
import { writeStories } from '../scripts/storybook/stories.mjs';
import { appInTheBrowser } from './vite-app';

// One story file per screen is written from .storybook/screens before Storybook looks for them.
await writeStories();

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineMain({
  framework: { name: '@storybook/nextjs-vite', options: { nextConfigPath: here('./next.config.mjs') } },
  stories: ['./.generated/**/*.stories.tsx'],
  staticDirs: ['../public'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { check: false, reactDocgen: false },
  // The app reads process.env in the browser build too. Nothing real is set here.
  previewHead: (head) => `${head}<script>window.process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:1'},cwd:()=>'/',versions:{},platform:'browser',argv:[],nextTick:(f,...a)=>queueMicrotask(()=>f(...a)),on(){},emitWarning(){}};window.global=window;window.__dirname='/';window.Buffer={from:(v)=>new TextEncoder().encode(String(v)),byteLength:(v)=>new TextEncoder().encode(String(v)).length,isBuffer:()=>false};</script>`,
  viteFinal: (config) => appInTheBrowser(config),
});
