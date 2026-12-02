import { describe, expect, it } from 'vitest'
import agilusUrdf from '../assets/agilus/kr6_r900_2.urdf?raw'
import armUrdf from '../assets/arm.urdf?raw'
import { sceneJoints } from '../../scenes/catalogue'

/** the moving joints of a URDF file, in order, with their limits */
function urdfJoints(text: string) {
  const out: Array<{ name: string; min: number; max: number }> = []
  for (const m of text.matchAll(/<joint\s+name="([^"]+)"\s+type="([^"]+)"[\s\S]*?<\/joint>/g)) {
    if (m[2] === 'fixed') continue
    const limit = /<limit\b[^>]*>/.exec(m[0])![0]
    const attr = (name: string) => Number(new RegExp(`${name}="([^"]+)"`).exec(limit)![1])
    out.push({ name: m[1], min: attr('lower'), max: attr('upper') })
  }
  return out
}

describe("the robot scenes' descriptions", () => {
  it("agree with the robots' URDF files", () => {
    expect(sceneJoints('arm')).toEqual(urdfJoints(armUrdf))
    expect(sceneJoints('agilus')).toEqual(urdfJoints(agilusUrdf))
    // the robot; its ghost's joints (ghost_joint_*) follow a trajectory's comparison, not a pose
    expect(sceneJoints('agilus-duo')).toEqual(sceneJoints('agilus'))
  })
})
