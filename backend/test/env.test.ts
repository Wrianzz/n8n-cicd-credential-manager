import assert from 'node:assert/strict'
import { test } from 'node:test'
import { booleanFromString } from '../src/utils/env.js'

test('string false dan 0 dibaca sebagai false', () => {
  for (const value of ['false', 'FALSE', ' false ', '0', 'no', 'off', '']) {
    assert.equal(booleanFromString(true).parse(value), false, `'${value}'`)
  }
})

test('string true dan 1 dibaca sebagai true', () => {
  for (const value of ['true', 'True', '1', 'yes', 'on']) {
    assert.equal(booleanFromString(false).parse(value), true, `'${value}'`)
  }
})

test('default dipakai kalau kosong, nilai asing ditolak', () => {
  assert.equal(booleanFromString(true).parse(undefined), true)
  assert.equal(booleanFromString(false).parse(undefined), false)
  assert.equal(booleanFromString(false).safeParse('ngawur').success, false)
})
