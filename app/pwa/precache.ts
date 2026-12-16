import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const TEMPLATE = join(import.meta.dirname, 'service-worker.js');
/** Every browser with service workers reads woff2. */
const SKIPPED = /^(sw\.js|_headers|_redirects)$|\.(map|woff)$/;

/** Writes dist/sw.js with everything the app needs to open and play without a network. */
export function precacheServiceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'obsidiana-precache',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(outDir.length + 1).replaceAll('\\', '/'))
        .filter((file) => !SKIPPED.test(file) && !file.split('/').some((part) => part.startsWith('.')))
        .sort();

      const template = readFileSync(TEMPLATE, 'utf8');
      const hash = createHash('sha256').update(template);
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));

      // Hosts redirect /index.html to /, and a redirected page cannot answer a navigation
      const urls = files.map((file) => (file === 'index.html' ? '/' : `/${file}`));
      writeFileSync(
        join(outDir, 'sw.js'),
        template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__PRECACHE__', JSON.stringify(urls, null, 2)),
      );
    },
  };
}
