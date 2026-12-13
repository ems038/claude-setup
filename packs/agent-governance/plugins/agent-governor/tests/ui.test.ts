import { describe, expect, test } from 'claude-code/testing'
import { barCells } from '../src/ui/atoms/Bar.ts'
import { mix } from '../src/ui/atoms/colors.ts'
import { SPRITE_PX, spritePixels } from '../src/ui/atoms/Sprite.ts'

describe('ui atoms', () => {
  test('mix blends two hex colours and clamps', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#102030', '#102030', 7)).toBe('#102030')
  })

  test('bar fills by ratio and never overflows its width', () => {
    expect(barCells(0.5, 10)).toBe(5)
    expect(barCells(2, 10)).toBe(10)
    expect(barCells(-1, 10)).toBe(0)
    expect(barCells(Number.NaN, 10)).toBe(0)
  })

  test('pixel sprite is a full RGBA square with a transparent background', () => {
    const px = spritePixels('implementer')
    expect(px.length).toBe(SPRITE_PX * SPRITE_PX * 4)
    expect(px[3]).toBe(0) // top-left corner is empty
    expect([...px].some((v, i) => i % 4 === 3 && v === 255)).toBe(true)
  })
})
