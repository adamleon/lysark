// The test course's second scene (docs/course-scenes.md, "Freed and counted"): one of every kind
// of object a course scene can have, each drawn so three.js gives it what it needs on the GPU.
// Its one joint, bend, bends a skinned bar. lysark check, which walks the every-scene lecture
// forward and back, then counts every WebGL object left on a slide without a scene: the engine's
// sweep (disposeSceneGraph) must have freed what each kind holds, and three.js must give it all
// back as the scene comes back. It brings a model of its own too, a GLB with a texture in it,
// imported with ?inline and read with loadModel ("Files a scene brings"), and a text file with
// ?raw: the check also sees that they load with no request and no blob: address, and check-dev
// that lysark dev serves them. Written as a course writes one, against lysark/api alone.
import { buildStage, disposeSceneGraph, loadModel, PID, PidChannel, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'
import markerFile from './models/marker.glb?inline'
// how many sides the ring has, as text
import ringSides from './models/ring.txt?raw'

interface PartsState {
  bend: { x: number; v: number; setpoint: number }
}

/** a small picture in the theme's colours, as a texture: a checker of these, row by row */
function picture(tokens: string[], size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  const colours = tokens.map((token) => new THREE.Color(sceneColor(token)))
  for (let i = 0; i < size * size; i++) {
    const colour = colours[(i + Math.floor(i / size)) % colours.length]
    data.set([Math.round(colour.r * 255), Math.round(colour.g * 255), Math.round(colour.b * 255), 255], i * 4)
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.needsUpdate = true
  return texture
}

async function build(): Promise<SceneInstance> {
  const root = new THREE.Group()
  root.name = 'scene:parts'
  root.add(buildStage())

  // the model it brings, with the file's own look, its largest side 0.15 m, on the floor at the back
  const marker = await loadModel(markerFile)
  const size = new THREE.Box3().setFromObject(marker).getSize(new THREE.Vector3())
  marker.scale.setScalar(0.15 / Math.max(size.x, size.y, size.z))
  marker.position.set(0.07, 0, -0.3)
  marker.updateMatrixWorld(true)
  marker.position.y -= new THREE.Box3().setFromObject(marker).min.y

  const dark = sceneColor('--parts-dark')
  const steel = sceneColor('--parts-steel')
  const signal = sceneColor('--parts-signal')
  const shadows = (object: THREE.Object3D) => object.traverse((node) => (node.castShadow = true))

  // a row of instanced boxes, each its own colour and its own share of a morph target (taller)
  const box = new THREE.BoxGeometry(0.06, 0.06, 0.06)
  const taller = box.attributes.position.clone()
  for (let i = 0; i < taller.count; i++) taller.setY(i, taller.getY(i) * 2.5)
  box.morphAttributes.position = [taller]
  const row = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.5 }), 5)
  const morphed = new THREE.Mesh(box)
  for (let i = 0; i < 5; i++) {
    row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-0.5 + i * 0.1, 0.05, -0.3))
    row.setColorAt(i, new THREE.Color(i % 2 ? steel : signal))
    morphed.morphTargetInfluences![0] = i / 4
    row.setMorphAt(i, morphed)
  }

  // a batched mesh: three boxes of one geometry, coloured
  const batched = new THREE.BatchedMesh(3, 24, 36, new THREE.MeshStandardMaterial({ roughness: 0.5 }))
  const block = batched.addGeometry(new THREE.BoxGeometry(0.08, 0.08, 0.08))
  for (let i = 0; i < 3; i++) {
    const at = batched.addInstance(block)
    batched.setMatrixAt(at, new THREE.Matrix4().makeTranslation(0.25 + i * 0.12, 0.04, -0.3))
    batched.setColorAt(at, new THREE.Color(i === 1 ? signal : dark))
  }

  // a skinned bar on two bones, which the joint bends at its middle; its tip is an anchor
  const bar = new THREE.BoxGeometry(0.05, 0.4, 0.05, 1, 8, 1)
  const indices: number[] = []
  const weights: number[] = []
  for (let i = 0; i < bar.attributes.position.count; i++) {
    const upper = bar.attributes.position.getY(i) > 0
    indices.push(upper ? 1 : 0, 0, 0, 0)
    weights.push(1, 0, 0, 0)
  }
  bar.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  bar.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  const base = new THREE.Bone()
  const knee = new THREE.Bone()
  knee.position.y = 0.2
  base.add(knee)
  const tip = new THREE.Group()
  tip.position.y = 0.2
  knee.add(tip)
  const arm = new THREE.SkinnedMesh(bar, new THREE.MeshStandardMaterial({ color: steel, roughness: 0.4, metalness: 0.3 }))
  arm.add(base)
  arm.bind(new THREE.Skeleton([base, knee]))
  arm.position.set(0, 0.2, 0)

  // a mesh whose shadow draws with its own materials: holes in it, from a picture's alpha
  const holes = picture(['--parts-dark', '--parts-signal'], 4)
  for (let i = 3; i < holes.image.data!.length; i += 8) holes.image.data![i] = 0
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.3),
    new THREE.MeshStandardMaterial({ color: dark, alphaMap: holes, alphaTest: 0.5, side: THREE.DoubleSide }),
  )
  screen.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaMap: holes, alphaTest: 0.5 })
  screen.customDistanceMaterial = new THREE.MeshDistanceMaterial({ alphaMap: holes, alphaTest: 0.5 })
  screen.position.set(-0.35, 0.25, 0.1)

  // a sprite, points and a line loop, each with a picture or a colour
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture(['--parts-signal', '--parts-steel'], 2) }))
  sprite.scale.setScalar(0.08)
  sprite.position.set(0.35, 0.3, 0.1)
  const dots = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.3, 0.02, 0.25, 0.35, 0.02, 0.25, 0.4, 0.02, 0.25], 3),
  )
  const points = new THREE.Points(dots, new THREE.PointsMaterial({ size: 0.03, map: picture(['--parts-steel'], 1) }))
  const sides = Number(ringSides.trim())
  const ring = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: sides }, (_, i) => new THREE.Vector3(Math.cos((i / sides) * 2 * Math.PI) * 0.12, 0.005, Math.sin((i / sides) * 2 * Math.PI) * 0.12)),
    ),
    new THREE.LineBasicMaterial({ color: signal }),
  )

  // a see-through bead, which three.js draws from a picture of the stage behind it that it keeps
  // for the page: the scene manager frees it (src/scene/transmission-targets.ts)
  const bead = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 24, 12),
    new THREE.MeshPhysicalMaterial({ color: steel, transmission: 1, roughness: 0.15, thickness: 0.05 }),
  )
  bead.position.set(-0.2, 0.05, 0.3)

  // a plate drawn by a shader of its own, whose uniforms hold pictures in an array and in a struct
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.12),
    new THREE.ShaderMaterial({
      uniforms: {
        maps: { value: [picture(['--parts-dark', '--parts-steel'], 2), picture(['--parts-signal'], 1)] },
        layer: { value: { map: picture(['--parts-steel', '--parts-signal'], 2), weight: 0.5 } },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'struct Layer { sampler2D map; float weight; };',
        'uniform sampler2D maps[2];',
        'uniform Layer layer;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec4 a = vUv.x < 0.5 ? texture2D(maps[0], vUv) : texture2D(maps[1], vUv);',
        '  gl_FragColor = mix(a, texture2D(layer.map, vUv), layer.weight);',
        '}',
      ].join('\n'),
    }),
  )
  plate.position.set(0, 0.07, 0.3)
  plate.rotation.x = -Math.PI / 2

  // a spot light that throws a picture (three only throws one with its shadow), and a point
  // light whose shadow the screen's distance material draws
  const spot = new THREE.SpotLight(sceneColor('--parts-light'), 2, 2, Math.PI / 6, 0.3)
  spot.position.set(0.2, 0.9, 0.4)
  spot.target.position.set(0, 0, 0)
  spot.map = picture(['--parts-light', '--parts-dark'], 4)
  spot.castShadow = true
  const bulb = new THREE.PointLight(sceneColor('--parts-light'), 0.4, 1.5)
  bulb.position.set(-0.5, 0.5, 0.4)
  bulb.castShadow = true

  for (const part of [row, batched, arm, screen]) shadows(part)
  root.add(row, batched, arm, screen, sprite, points, ring, plate, bead, spot, spot.target, bulb, marker)

  const defaultGains = { bend: { kp: 25, ki: 0, kd: 8 } }
  const channels: Record<string, PidChannel> = {
    bend: new PidChannel({
      x0: 0,
      pid: new PID({ ...defaultGains.bend, outMin: -30, outMax: 30 }),
      min: -0.8,
      max: 0.8,
      apply: (angle) => {
        knee.rotation.z = angle
      },
    }),
  }

  return {
    root,
    anchors: { tip },
    channels,
    defaults: {
      joints: { bend: 0 },
      camera: { lookAt: [0, 0.15, 0], offset: [0.3, 0.6, 1.4] },
    },
    defaultGains,
    serialize(): PartsState {
      const channel = channels.bend
      return { bend: { x: channel.x, v: channel.v, setpoint: channel.setpoint } }
    },
    restore(state) {
      const saved = (state as PartsState).bend
      const channel = channels.bend
      channel.x = saved.x
      channel.v = saved.v
      channel.setpoint = saved.setpoint
      channel.pid.reset()
      knee.rotation.z = saved.x
    },
    dispose() {
      disposeSceneGraph(root)
    },
  }
}

const scene: SceneModule = { id: 'parts', build }
export default scene
