import { describe, expect, it } from 'vitest'
import { CLASSROOM, classroomScale } from './panel-aids'

describe('classroomScale', () => {
  it('fits the 16:9 stage into the panel, whichever side is tighter', () => {
    expect(classroomScale(800, 900)).toBeCloseTo(0.5) // narrow panel: width decides
    expect(classroomScale(1600, 450)).toBeCloseTo(0.5) // wide panel: height decides
    expect(classroomScale(1200, 675)).toBeCloseTo(0.75) // exactly 16:9
  })

  it('never scales up past the stage size', () => {
    expect(classroomScale(3200, 1800)).toBe(1)
    expect(classroomScale(CLASSROOM.width, CLASSROOM.height)).toBe(1)
  })

  it('is 1 for a panel without a size yet', () => {
    expect(classroomScale(0, 0)).toBe(1)
    expect(classroomScale(Number.NaN, 500)).toBe(1)
  })
})
