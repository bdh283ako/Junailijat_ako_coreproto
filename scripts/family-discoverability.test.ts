import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterDiscoverableFamilyProfiles,
  shouldIncludeFamilyForViewer,
} from '../src/lib/family-discoverability'

test('excludes profiles that opted out of family discovery', () => {
  const profiles = [
    { id: 1, familyProfile: { privacy: { discoverable: false } } },
    { id: 2, familyProfile: { privacy: { discoverable: true } } },
  ]

  assert.deepEqual(
    filterDiscoverableFamilyProfiles(profiles).map(({ id }) => id),
    [2],
  )
})

test('keeps explicitly discoverable profiles visible', () => {
  const profiles = [
    { id: 1, familyProfile: { privacy: { discoverable: true } } },
    { id: 2, familyProfile: { familyName: 'Family', area: 'Helsinki' } },
  ]

  assert.deepEqual(
    filterDiscoverableFamilyProfiles(profiles).map(({ id }) => id),
    [1, 2],
  )
})

test('keeps existing mutual matches visible even when discoverable is false', () => {
  const hiddenProfile = { privacy: { discoverable: false } }
  assert.equal(shouldIncludeFamilyForViewer(hiddenProfile, false), false)
  assert.equal(shouldIncludeFamilyForViewer(hiddenProfile, true), true)
})
