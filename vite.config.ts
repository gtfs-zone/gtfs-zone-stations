import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { execSync } from 'child_process';
import { readFileSync, realpathSync } from 'fs';
import { resolve } from 'path';

let version: string;
try {
  // Exactly on a tag: use the clean tag name (e.g. "0.3.1").
  version = execSync('git describe --tags --exact-match', { stdio: 'pipe' })
    .toString()
    .trim()
    .replace(/^v/, '');
} catch {
  try {
    // Between tags: tag + commit count + hash (e.g. "0.3.1-2-gabc1234").
    version = execSync('git describe --tags --long --always')
      .toString()
      .trim()
      .replace(/^v/, '');
  } catch {
    version = '0.0.0-development';
  }
}

// Real path of gtfs-zone-web-common: the pnpm store copy, or the sibling
// checkout while `pnpm common:local` links it.
const webCommonDir = realpathSync(
  resolve(import.meta.dirname, 'node_modules/gtfs-zone-web-common')
);
const webCommonPeers = Object.keys(
  JSON.parse(readFileSync(resolve(webCommonDir, 'package.json'), 'utf-8'))
    .peerDependencies
);

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  root: 'web',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: {
    port: 8082,
    host: true,
    fs: {
      allow: [searchForWorkspaceRoot(import.meta.dirname), webCommonDir],
    },
  },
  css: {
    postcss: './postcss.config.js',
  },
  resolve: {
    alias: {
      // The real path, so the app's imports and web-common's relative ones get
      // the same module URL (a path through node_modules gets a ?v= query)
      'gtfs-zone-web-common': resolve(webCommonDir, 'src'),
    },
    // Resolves web-common's peers from this app, not from a linked checkout's
    // own node_modules, so the page holds one copy of each
    dedupe: webCommonPeers,
  },
  optimizeDeps: {
    // gtfs-zone-web-common ships raw .ts; let vite transform it as source
    exclude: ['gtfs-zone-web-common'],
  },
});
