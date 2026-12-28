import { Then } from '@cucumber/cucumber'
import { checkBuild } from '../measure/check-build'

Then('the normal build contains no trace exporter', () => {
  checkBuild('dist', false)
})
