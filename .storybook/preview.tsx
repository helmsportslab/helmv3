import '../src/app/globals.css';
import '@/styles/design-tokens.css';
import './label.css';
import { definePreview } from '@storybook/nextjs-vite';
import { Suspense } from 'react';
import { ToastStack } from '@/components/fairway/feedback/ToastStack';
import { TooltipProvider } from '@/components/ui/tooltip';

let opened: string | null = null;

// Nothing here has a server: a request to anything but this Storybook's own files is answered "unavailable".
const ownFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (url.origin === location.origin && !url.pathname.startsWith('/api/')) return ownFetch(input, init);
  return new Response('{}', { status: 503, headers: { 'content-type': 'application/json' } });
};
navigator.sendBeacon = () => true;

export default definePreview({
  addons: [],
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true },
    react: { rsc: false },
    controls: { disable: true },
    actions: { disable: true },
    options: { storySort: { order: ['Clubhouse', 'BaseballHelm', 'Lift Lab', 'Admin Bridge', 'Admin CRM', 'Sign in and sign up', 'Public'] } },
    viewport: {
      options: {
        phone: { name: 'Phone', styles: { width: '402px', height: '874px' }, type: 'mobile' },
        desktop: { name: 'Desktop', styles: { width: '1440px', height: '932px' }, type: 'desktop' },
      },
    },
  },
  globalTypes: {
    label: { description: 'Route label', toolbar: { title: 'Route label', items: [{ value: 'on', title: 'Show the route label' }, { value: 'off', title: 'Hide the route label' }], dynamicTitle: true } },
  },
  initialGlobals: { label: 'on' },
  loaders: [
    // Pages keep caches at module level, so each story starts from a fresh page.
    async ({ id }) => {
      if (opened && opened !== id) {
        location.reload();
        await new Promise(() => {});
      }
      opened = id;
      localStorage.clear();
      sessionStorage.clear();
    },
  ],
  decorators: [
    (Story, { parameters, globals }) => (
      <TooltipProvider delayDuration={300} skipDelayDuration={150}>
        <Suspense fallback={null}>
          <Story />
        </Suspense>
        <ToastStack />
        {globals.label === 'on' && parameters.screen ? (
          <aside className="sb-screen-label">
            <b>Sample data</b> {parameters.screen.route} <span>{parameters.screen.file}</span>
          </aside>
        ) : null}
      </TooltipProvider>
    ),
  ],
});
