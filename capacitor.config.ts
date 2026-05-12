import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alqari.quran',
  appName: 'Al-Qari',
  webDir: 'dist',
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    scheme: 'Al-Qari',
  },
  server: {
    iosScheme: 'https',
  },
};

export default config;
