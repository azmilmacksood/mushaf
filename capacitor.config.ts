import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alqari.quran',
  appName: 'Mushaf Al-Qari',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
  ios: {
    contentInset: 'never',
    preferredContentMode: 'mobile',
    scheme: 'Mushaf Al-Qari',
    scrollEnabled: false,
  },
  server: {
    iosScheme: 'https',
  },
};

export default config;
