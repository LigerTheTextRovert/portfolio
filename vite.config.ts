import { defineConfig } from 'vite';
import { buildNotes } from './scripts/build-notes.mjs';

import { cloudflare } from "@cloudflare/vite-plugin";

const NOTES_MARKER = '<!-- notes-list -->';

function notesPlugin() {
  let homeHtml = '';
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    name: 'portfolio-notes',
    async config() {
      const result = await buildNotes();
      homeHtml = result.homeHtml;
      return {
        build: {
          rollupOptions: {
            input: result.inputs,
          },
        },
      };
    },
    transformIndexHtml(html: string) {
      if (!html.includes(NOTES_MARKER)) return html;
      return html.replace(NOTES_MARKER, homeHtml);
    },
    configureServer(server: { watcher: any; ws: { send: (p: unknown) => void } }) {
      const rebuild = async (file: string) => {
        if (!/[\\/](src[\\/](notes|templates))[\\/]/.test(file)) return;
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const result = await buildNotes();
          homeHtml = result.homeHtml;
          server.ws.send({ type: 'full-reload' });
        }, 80);
      };
      server.watcher.on('add', rebuild);
      server.watcher.on('change', rebuild);
      server.watcher.on('unlink', rebuild);
    },
  };
}

export default defineConfig({
  plugins: [notesPlugin(), cloudflare()],
});