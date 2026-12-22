import { mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';
import { vitestPreset } from 'gtfs-zone-web-common/testing/vitest-preset.js';

export default mergeConfig(viteConfig, vitestPreset());
