import {describe, expect, it} from 'vitest'
import Color from 'colorjs.io'
import {toStoredHex} from '../../renderer/colorHex.ts'

describe('toStoredHex', () => {
  it.each([
    ['#ff0000', false, '#ff0000'],
    ['#f00', false, '#ff0000'],
    ['#ff000080', false, '#ff0000'],
    ['#ff0000', true, '#ff0000ff'],
    ['#f00c', true, '#ff0000cc'],
    ['rgb(34 197 94 / 50%)', true, '#22c55e80'],
  ])('stores %s with alpha %s as %s', (input, alpha, expected) => {
    expect(toStoredHex(new Color(input), alpha)).toBe(expected)
  })
})
