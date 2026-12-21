import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: ['web/src/styles/main.css'],
  project: ['web/src/**/*.{ts,css}'],
  ignoreBinaries: [
    'cz', // commitizen CLI
  ],
  ignoreExportsUsedInFile: true,
};

export default config;
