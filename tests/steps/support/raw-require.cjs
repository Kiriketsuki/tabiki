const fs = require('node:fs')

// tsx compiles Vite's `*.md?raw` import to a CommonJS require whose resolved
// filename ends in `.md`. Teach Node to return the source text before Cucumber
// imports step definitions that exercise SkillPackageService.
require.extensions['.md'] = (module, filename) => {
  module.exports = fs.readFileSync(filename, 'utf8')
}
