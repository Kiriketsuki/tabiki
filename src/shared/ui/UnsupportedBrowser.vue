<template>
  <div class="unsupported-browser">
    <div class="unsupported-browser__card">
      <div class="unsupported-browser__icon" aria-hidden="true">
        <FieldIcon name="warning" />
      </div>

      <h1 class="unsupported-browser__title">Browser not supported</h1>

      <p class="unsupported-browser__body">
        Tabiki requires a modern browser with
        <strong>Origin Private File System (OPFS)</strong> support to store your
        trips offline. Please upgrade to one of the browsers below.
      </p>

      <ul class="unsupported-browser__requirements" role="list">
        <li
          v-for="browser in supportedBrowsers"
          :key="browser.name"
          class="unsupported-browser__browser"
        >
          <span class="unsupported-browser__browser-name">
            {{ browser.name }}
          </span>
          <span class="unsupported-browser__browser-version">
            {{ browser.minVersion }}+
          </span>
          <a
            :href="browser.downloadUrl"
            class="unsupported-browser__download-link"
            target="_blank"
            rel="noopener noreferrer"
            ><FieldIcon name="download" /> Download
          </a>
        </li>
      </ul>

      <p class="unsupported-browser__note">
        {{ firefoxPrivateBrowsingNote }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
interface SupportedBrowser {
  name: string
  minVersion: string
  downloadUrl: string
}

const supportedBrowsers: SupportedBrowser[] = [
  {
    name: 'Google Chrome / Microsoft Edge',
    minVersion: '86',
    downloadUrl: 'https://www.google.com/chrome/',
  },
  {
    name: 'Safari',
    minVersion: '15.2',
    downloadUrl: 'https://www.apple.com/safari/',
  },
  {
    name: 'Mozilla Firefox',
    minVersion: '111',
    downloadUrl: 'https://www.mozilla.org/firefox/',
  },
]

const firefoxPrivateBrowsingNote =
  'Note: Firefox in Private Browsing mode does not support local storage.'
</script>

<style scoped>
.unsupported-browser {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100dvh;
  padding: 1.5rem;
  background-color: var(--color-bg);
  background-image: var(--texture-bg);
}

.unsupported-browser__card {
  width: 100%;
  max-width: 28rem;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-modal);
  padding: 2rem 1.5rem;
  text-align: center;
  box-shadow: var(--shadow-md);
}

.unsupported-browser__icon {
  width: 3rem;
  height: 3rem;
  margin: 0 auto 1rem;
  color: var(--color-accent-danger);
}

.unsupported-browser__icon svg {
  width: 100%;
  height: 100%;
}

.unsupported-browser__title {
  font-family: var(--font-display);
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-ink);
  margin: 0 0 0.75rem;
}

.unsupported-browser__body {
  font-size: 0.9375rem;
  color: var(--color-ink-dim);
  margin: 0 0 1.5rem;
  line-height: 1.6;
}

.unsupported-browser__requirements {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.unsupported-browser__browser {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 0.875rem;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  font-size: 0.875rem;
}

.unsupported-browser__browser-name {
  flex: 1;
  text-align: left;
  font-weight: 500;
  color: var(--color-ink);
}

.unsupported-browser__browser-version {
  color: var(--color-ink-dim);
}

.unsupported-browser__download-link {
  color: var(--color-accent-primary);
  text-decoration: none;
  font-weight: 500;
}

.unsupported-browser__download-link:hover {
  text-decoration: underline;
}

.unsupported-browser__note {
  margin-top: 1rem;
  font-size: 0.8125rem;
  color: var(--color-ink-dim);
  font-style: italic;
}
</style>
