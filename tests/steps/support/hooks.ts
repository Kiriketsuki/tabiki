import Module from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { After, Before, Status, setDefaultTimeout } from '@cucumber/cucumber'
import type { TrKipWorld } from './world'

// Shim Vite ?raw imports for the Cucumber/tsx runner.
// Vite transforms `import x from 'file?raw'` into the file content as a string,
// but tsx (Node.js) has no such transform. We intercept Module._load to handle
// these paths before any step file that imports a service using ?raw is loaded.

// Patch Node's internal module loader to handle ?raw imports.
// Cast through unknown to bypass the structural incompatibility with typeof Module.
const nodeModule = Module as unknown as Record<
  string,
  (request: string, ...rest: unknown[]) => unknown
>
const _origLoad = nodeModule['_load'].bind(Module) as (
  request: string,
  ...rest: unknown[]
) => unknown
const _origResolve = nodeModule['_resolveFilename'].bind(Module) as (
  request: string,
  ...rest: unknown[]
) => unknown

nodeModule['_resolveFilename'] = function (
  request: string,
  ...rest: unknown[]
) {
  if (request.endsWith('?raw')) return request
  return _origResolve(request, ...rest)
}

nodeModule['_load'] = function (request: string, ...rest: unknown[]) {
  if (request.endsWith('?raw')) {
    const cwd = process.cwd()
    const filePath = request
      .slice(0, -4) // strip ?raw
      .replace(/^@\/\.\.\//, resolve(cwd) + '/')
      .replace(/^@\//, resolve(cwd, 'src') + '/')
    const content = readFileSync(filePath, 'utf-8')
    return { __esModule: true, default: content }
  }
  return _origLoad(request, ...rest)
}

setDefaultTimeout(30_000)

Before(async function (this: TrKipWorld) {
  await this.launchBrowser()
})

After(async function (this: TrKipWorld, scenario) {
  if (scenario.result?.status === Status.FAILED) {
    const screenshot = await this.page.screenshot()
    this.attach(screenshot, 'image/png')
  }
  await this.closeBrowser()
})
