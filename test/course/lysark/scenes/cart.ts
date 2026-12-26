// The test course's own scene (docs/course-scenes.md): a cart on a rail, which
// its one joint, x, moves along the rail. It is written as a course writes one,
// against lysark/api alone, and engine CI builds it in the test course with the
// engine installed as a course installs it; lysark check compares it with
// cart.yaml beside it and counts what it leaves on the GPU. Its colours are the
// course's own tokens, which lysark/custom.css sets.
import { buildStage, disposeSceneGraph, PID, PidChannel, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

interface CartState {
  x: { x: number; v: number; setpoint: number }
}

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:cart'
  root.add(buildStage())

  const graphite = new THREE.MeshStandardMaterial({ color: sceneColor('--cart-dark'), roughness: 0.6 })
  const steel = new THREE.MeshStandardMaterial({ color: sceneColor('--cart-rail'), roughness: 0.35, metalness: 0.4 })
  const signal = new THREE.MeshStandardMaterial({ color: sceneColor('--cart-body'), roughness: 0.45 })

  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.12), steel)
  rail.position.y = 0.02
  const stop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.16), graphite)
  stop.position.set(0.82, 0.06, 0)

  // the cart: a body on four wheels, its origin on the rail
  const cart = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.22), signal)
  body.position.y = 0.13
  cart.add(body)
  for (const [x, z] of [[-0.1, -0.09], [-0.1, 0.09], [0.1, -0.09], [0.1, 0.09]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 24), graphite)
    wheel.rotation.x = Math.PI / 2
    wheel.position.set(x, 0.075, z)
    cart.add(wheel)
  }
  for (const part of [rail, stop, cart]) {
    part.traverse((object) => {
      object.castShadow = true
    })
  }
  root.add(rail, stop, cart)

  const defaultGains = { x: { kp: 30, ki: 0, kd: 9 } }
  const channels: Record<string, PidChannel> = {
    x: new PidChannel({
      x0: 0,
      pid: new PID({ ...defaultGains.x, outMin: -20, outMax: 20 }),
      min: -0.6,
      max: 0.6,
      apply: (x) => {
        cart.position.x = x
      },
    }),
  }

  return {
    root,
    anchors: { cart, stop },
    channels,
    defaults: {
      joints: { x: 0 },
      camera: { lookAt: [0, 0.1, 0], offset: [0.4, 0.6, 1.4] },
    },
    defaultGains,
    serialize(): CartState {
      const channel = channels.x
      return { x: { x: channel.x, v: channel.v, setpoint: channel.setpoint } }
    },
    restore(state) {
      const saved = (state as CartState).x
      const channel = channels.x
      channel.x = saved.x
      channel.v = saved.v
      channel.setpoint = saved.setpoint
      channel.pid.reset()
      cart.position.x = saved.x
    },
    dispose() {
      disposeSceneGraph(root)
    },
  }
}

const scene: SceneModule = { id: 'cart', build }
export default scene
