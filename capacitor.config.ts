import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alqari.quran',
  appName: 'Mushaf Al-Qari',
  webDir: 'dist',
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    scheme: 'Mushaf Al-Qari',
  },
  server: {
    iosScheme: 'https',
  },
};

export default config;
