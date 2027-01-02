import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: ['web/src/styles/main.css'],
  project: ['web/src/**/*.{ts,css}', 'e2e/**/*.ts'],
  ignoreDependencies: [
    // Global GeoJSON namespace, referenced without an import
    '@types/geojson',
  ],
  ignoreBinaries: [
    'cz', // commitizen CLI
  ],
  ignoreExportsUsedInFile: true,
};

export default config;
