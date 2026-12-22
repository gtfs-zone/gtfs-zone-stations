import { defineConfig, searchForWorkspaceRoot, type Plugin } from 'vite';
import { execSync } from 'child_process';
import { cpSync, existsSync, readFileSync, realpathSync } from 'fs';
import { resolve, sep } from 'path';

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

const PUBLISHED_DATA = 'https://stations-data.gtfs.zone/';

/**
 * The dataset the page reads. The dev server serves a folder at data/:
 * STATIONS_DATA, else web/dev-data, else the fixtures. A build reads the
 * published files, unless STATIONS_DATA names a folder to copy into it.
 */
function stationData(): Plugin {
  const chosen = process.env.STATIONS_DATA;
  const folder = resolve(
    import.meta.dirname,
    chosen ??
      ['web/dev-data', 'fixtures/published'].find((path) =>
        existsSync(resolve(import.meta.dirname, path, 'index.json'))
      )!
  );
  let outDir = '';
  return {
    name: 'station-data',
    config: (_config, { command }) => ({
      define: {
        __DATA_URL__: JSON.stringify(
          command === 'serve' || chosen ? 'data/' : PUBLISHED_DATA
        ),
      },
    }),
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.config.logger.info(`[station-data] ${folder}`);
      server.middlewares.use(`${server.config.base}data`, (req, res) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]);
        const file = resolve(folder, `.${path}`);
        if (
          !file.startsWith(folder + sep) ||
          !file.endsWith('.json') ||
          !existsSync(file)
        ) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(file));
      });
    },
    writeBundle() {
      if (chosen) {
        cpSync(folder, resolve(outDir, 'data'), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [stationData()],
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
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    include: ['maplibre-gl'],
    // gtfs-zone-web-common ships raw .ts; let vite transform it as source
    exclude: ['gtfs-zone-web-common'],
  },
});
