/**
 * Lights a character holds, in the Realms of the Fifth System system (SRD 5.2.1, Equipment: "Candle", "Lamp",
 * "Lantern, Bullseye", "Lantern, Hooded", "Oil", "Tinderbox", "Torch"; owner, 2026-11-27):
 *
 * - A light is held in a hand, as a weapon is drawn, and sheds light only while lit: Light it with a
 *   Tinderbox, a Bonus Action; Douse it, a Utilize action (the SRD's for burning Oil). A lit light is
 *   doused before it is stowed.
 * - A Candle and a Torch burn for 1 hour, then are used up. A Lamp and the Lanterns burn Oil: lighting
 *   one with none left in it takes a flask of Oil carried, which burns for 6 hours, not all at once.
 * - A Hooded Lantern's hood is lowered or raised as a Bonus Action: lowered, it sheds only Dim Light
 *   5 feet round. A Bullseye Lantern lights a 60-foot Cone the way its bearer faces.
 *
 * Burn time runs down by the rounds of the table's game time, a turn or a rest at a time. A Torch or a
 * Candle put out early keeps what is left of its hour, as Oil does (owner, 2026-11-27).
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { State } from '../../types/state.ts'

/** A light's Bright and Dim reach in feet, how long it burns in rounds (or on Oil), and a Bullseye's Cone. */
type LightKind = { bright: number; dim: number; burns: number | 'oil'; cone?: true; hood?: true }

const HOUR = 600
const LIGHTS: Readonly<Record<string, LightKind>> = {
  'Candle': { bright: 5, dim: 5, burns: HOUR },
  'Torch': { bright: 20, dim: 20, burns: HOUR },
  'Lamp': { bright: 15, dim: 30, burns: 'oil' },
  'Lantern, Hooded': { bright: 30, dim: 30, burns: 'oil', hood: true },
  'Lantern, Bullseye': { bright: 60, dim: 60, burns: 'oil', cone: true },
}
/** A flask of Oil in a Lamp or a Lantern: 6 hours. */
const OIL_ROUNDS = 6 * HOUR
const OIL = 'Oil'
const TINDERBOX = 'Tinderbox'
/** A Cone's half-angle: its width at any point is that point's distance from its origin. */
const CONE_HALF_ANGLE = (Math.atan(0.5) * 180) / Math.PI
/** A Hooded Lantern with its hood down: Dim Light 5 feet round. */
const HOODED_DOWN = { bright: 0, dim: 5 }

/** Whether a thing carried is a light. */
export const isLight = (name: string): boolean => name in LIGHTS

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')
const lightBySlug = (id: string): string | undefined => Object.keys(LIGHTS).find(name => slug(name) === id)

/** The lights in its hands, each once. */
const heldLights = (state: State): string[] => [...new Set([state.hands.main, state.hands.off].flatMap(name => (name && isLight(name) ? [name] : [])))]

/** Whether a light it holds is lit. */
export const lit = (state: State, name: string): boolean => Boolean(state.lights?.[name]?.lit)

/** The light it sheds, its brightest lit light in hand: Bright and Dim reach in feet, and a Cone's half-angle; null for none. */
export function shedLight(state: State): { bright: number; dim: number; cone?: number } | null {
  const shed = heldLights(state).filter(name => lit(state, name)).map(name => {
    const kind = LIGHTS[name]!
    if (kind.hood && state.hoodDown) return HOODED_DOWN
    return { bright: kind.bright, dim: kind.dim, ...(kind.cone ? { cone: CONE_HALF_ANGLE } : {}) }
  })
  type Shed = { bright: number; dim: number; cone?: number }
  return shed.reduce<Shed | null>((best, each) => (!best || each.bright + each.dim > best.bright + best.dim ? each : best), null)
}

/** Light, Douse, and a Hooded Lantern's hood, for each light it holds. */
export function lightVerbs(state: State): Verb[] {
  const verbs: Verb[] = []
  for (const name of heldLights(state)) {
    const kind = LIGHTS[name]!
    const short = name.replace(/^Lantern, /, '')
    if (lit(state, name)) {
      verbs.push({ id: `douse-${slug(name)}`, label: `Douse the ${short}`, short: 'Douse', icon: 'timer_0', cost: 'action', target: 'none', repeats: false })
      if (kind.hood) {
        const label = state.hoodDown ? 'Raise the hood' : 'Lower the hood'
        verbs.push({ id: 'hood', label, short: 'Hood', icon: 'flip_half', cost: 'bonus', target: 'none', repeats: false })
      }
      continue
    }
    const fueled = kind.burns !== 'oil' || (state.lights?.[name]?.left ?? 0) > 0 || state.gear.some(item => item.name === OIL && item.count > 0)
    const why = !state.gear.some(item => item.name === TINDERBOX) ? 'Lighting it wants a Tinderbox.' : !fueled ? 'No Oil to burn in it.' : null
    verbs.push({
      id: `light-${slug(name)}`, label: `Light the ${short}`, short: 'Light', icon: 'timer_100', cost: 'bonus', target: 'none', repeats: false,
      ...(why ? { unavailable: why } : {}),
    })
  }
  return verbs
}

/** Takes a light's verb, or null for one that is none. */
export function takeLight(state: State, verb: string): { logged: Logged[] } | { refused: string } | null {
  if (verb === 'hood') {
    state.hoodDown = !state.hoodDown
    return { logged: [{ text: state.hoodDown ? 'lowers its lantern\'s hood.' : 'raises its lantern\'s hood.' }] }
  }
  const [, act, id] = /^(light|douse)-(.+)$/.exec(verb) ?? []
  const name = id ? lightBySlug(id) : undefined
  if (!act || !name || !heldLights(state).includes(name)) return null
  const lights = (state.lights ??= {})
  const kind = LIGHTS[name]!
  const short = name.replace(/^Lantern, /, '')
  if (act === 'douse') {
    lights[name] = { lit: false, left: lights[name]?.left ?? 0 }
    return { logged: [{ text: `douses its ${short}.` }] }
  }
  let left = lights[name]?.left ?? (kind.burns === 'oil' ? 0 : kind.burns)
  let filled = ''
  if (kind.burns === 'oil' && left <= 0) {
    const oil = state.gear.find(item => item.name === OIL && item.count > 0)
    if (!oil) return { refused: 'No Oil to burn in it.' }
    oil.count -= 1
    state.gear = state.gear.filter(item => item.count > 0)
    left = OIL_ROUNDS
    filled = ', a flask of Oil in it'
  }
  lights[name] = { lit: true, left }
  return { logged: [{ text: `lights its ${short} with a Tinderbox${filled}.` }] }
}

/** What so many rounds of game time do to the lights it has lit: they burn down, and burn out. */
export function burnLights(state: State, rounds: number): Logged[] {
  const lines: Logged[] = []
  for (const [name, light] of Object.entries(state.lights ?? {})) {
    if (!light.lit) continue
    light.left -= rounds
    if (light.left > 0) continue
    const kind = LIGHTS[name]
    if (kind?.burns === 'oil') {
      state.lights![name] = { lit: false, left: 0 }
      lines.push({ text: `its ${name.replace(/^Lantern, /, '')} burns its Oil out.` })
      continue
    }
    // A Candle or a Torch burned down is used up.
    delete state.lights![name]
    const item = state.gear.find(each => each.name === name)
    if (item) item.count -= 1
    if (item && item.count <= 0) {
      state.gear = state.gear.filter(each => each !== item)
      const { main, off, both } = state.hands
      state.hands = { main: main === name ? null : main, off: off === name ? null : off, both: main === name ? false : both }
    }
    lines.push({ text: `its ${name} burns out.` })
  }
  return lines
}
