import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(file, 'utf8')
const hosts = ['tabiki.app', 'tabiki.tetsuhiro.dev']

function xml(path: string) {
  return new DOMParser().parseFromString(read(path), 'application/xml')
}

describe('The phones claim only the page of a shared trip', () => {
  it('keeps the link out of the Android task and apart from tickets', () => {
    const manifest = xml('android/app/src/main/AndroidManifest.xml')
    const name = (node: Element) => node.getAttribute('android:name')
    const entries = [...manifest.querySelectorAll('activity')]
    const receiver = entries.find((node) => name(node) === '.LinkActivity')!
    expect(receiver.getAttribute('android:noHistory')).toBe('true')
    expect(receiver.getAttribute('android:excludeFromRecents')).toBe('true')
    expect(receiver.getAttribute('android:taskAffinity')).toBe('')
    const filter = receiver.querySelector('intent-filter')!
    expect(filter.getAttribute('android:autoVerify')).toBe('true')
    expect(name(filter.querySelector('action')!)).toBe(
      'android.intent.action.VIEW',
    )
    expect([...filter.querySelectorAll('category')].map(name).sort()).toEqual([
      'android.intent.category.BROWSABLE',
      'android.intent.category.DEFAULT',
    ])
    const data = [...filter.querySelectorAll('data')]
    const values = (key: string) =>
      data.map((node) => node.getAttribute('android:' + key)).filter(Boolean)
    expect(values('host')).toEqual(hosts)
    expect(values('scheme')).toContain('https')
    expect(values('path')).toEqual(['/s', '/s/'])
    expect(values('pathPrefix')).toEqual([])
    const main = entries.find((node) => name(node) === '.MainActivity')!
    expect(
      [...main.querySelectorAll('data')].some((node) =>
        node.hasAttribute('android:host'),
      ),
    ).toBe(false)
  })

  it('gives the domain settings their own file in Xcode', () => {
    const project = read('ios/App/App.xcodeproj/project.pbxproj')
    const files = project.matchAll(
      /^\s*([0-9A-F]{24}) .+ = \{isa = PBXFileReference;.*$/gm,
    )
    const refs = [...files]
    expect(
      refs.some(([line]) => line.includes('path = App.entitlements;')),
    ).toBe(true)
    expect(new Set(refs.map(([, id]) => id)).size).toBe(refs.length)
  })

  it('gives both iPhone builds the two domains and no custom scheme', () => {
    const project = read('ios/App/App.xcodeproj/project.pbxproj')
    expect(
      project.match(/CODE_SIGN_ENTITLEMENTS = App\/App.entitlements;/g),
    ).toHaveLength(2)
    const settings = xml('ios/App/App/App.entitlements')
    const key = settings.querySelector('key')
    expect(key?.textContent).toBe('com.apple.developer.associated-domains')
    expect(
      [...settings.querySelectorAll('array string')].map(
        (node) => node.textContent,
      ),
    ).toEqual(hosts.map((host) => 'applinks:' + host))
    expect(read('ios/App/App/Info.plist')).not.toContain('CFBundleURLSchemes')
  })
})
