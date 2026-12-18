import type Color from 'colorjs.io'

// Store colors as full-length hex (#rrggbb, or #rrggbbaa with alpha), as before
// vue-accessible-color-picker 6 started collapsing hex values (#f00, #f00c).
export function toStoredHex(color: Color, alpha: boolean): string {
  return color.to('srgb').toString({format: 'hex', alpha, collapse: false})
}
