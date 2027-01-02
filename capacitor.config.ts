import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.goword.app',
  appName: 'GoWord',
  webDir: 'android-assets',
  plugins: {
    CapacitorUpdater: {
      autoUpdate: 'off',
      appReadyTimeout: 15000,
      responseTimeout: 60,
    },
  },
};

export default config;