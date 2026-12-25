import type { CapacitorConfig } from '@capacitor/cli'

// readbook的 Android 壳：网页产物全部打进 APK，离线可用；界面数据存本机 WebView 的 IndexedDB。
const config: CapacitorConfig = {
  appId: 'com.readbook.reader',
  appName: 'readbook',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#f5f1e8',
  },
}

export default config
