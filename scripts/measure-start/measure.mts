import config from '../../vite.config'
export default {
  ...config,
  plugins: [
    {
      name: 'bench-db',
      enforce: 'pre',
      transform(source, id) {
        if (id.endsWith('/SqliteAdapter.ts')) {
          return source.replace(
            'this.#sqlite3 = SQLite.Factory(module)',
            `
        const sqlite = SQLite.Factory(module)
        this.#sqlite3 = Object.create(sqlite)
        for (const method of ['open_v2','exec','execWithParams']) {
          this.#sqlite3[method] = async (...args) => {
            const perf = window.__bench
            const start = performance.now()
            const guards = perf.asyncMs
            ++perf.active
            try { return await sqlite[method](...args) } finally {
              perf.sql.push({op:args[1]?.toString().slice(0,60),ms:performance.now()-start,asyncMs:perf.asyncMs-guards})
              --perf.active
              perf.last=performance.now()
            }
          }
        }
      `,
          )
        }
        if (id.endsWith('/vfs/IDBAtomicVFS.js')) {
          return source
            .replace(
              'return await step()',
              `
        const perf = window.__bench
        const start=performance.now()
        try {return await step()} finally {perf.asyncMs+=performance.now()-start}
      `,
            )
            .replace(
              'const result = await file.locks.lock(flags)',
              `
        const tick=performance.now()
        const result = await file.locks.lock(flags)
        window.__bench.locks.push(performance.now()-tick)
      `,
            )
        }
      },
    },
    ...config.plugins,
  ],
}
