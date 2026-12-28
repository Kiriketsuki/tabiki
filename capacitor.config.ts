import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The only place that holds the name of the phone app. Gradle reads it from the
 * copy that `cap sync` makes. The name of the real app can never change after its
 * first release, so the test app has its own.
 */
const config: CapacitorConfig = {
  appId: 'app.tabiki.test',
  appName: 'Tabiki Test',
  webDir: 'dist',
  // The bridge sees every value that goes into the database, including share links.
  loggingBehavior: 'none',
}

export default config
