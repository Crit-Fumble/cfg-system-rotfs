/**
 * Falling off a mount, as SRD 5.2.1 Mounted Combat has it: "If an effect is about to move your mount against its will while
 * you're on it, you must succeed on a DC 10 Dexterity saving throw or fall off, landing with the Prone condition (see "Rules
 * Glossary") in an unoccupied space within 5 feet of the mount. While mounted, you must make the same save if you're knocked
 * Prone or the mount is." A rider knocked Prone that makes the save keeps its seat, Prone (owner, 2026-11-30).
 */
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { Unseating } from '@crit-fumble/core-engine/types/system/movement'
import { savingThrow } from './combat.ts'
import type { State } from '../../types/state.ts'

const STAY_ON_DC = 10

/** Whether a rider shaken on its mount, however it was, comes off, Prone, by a DC 10 Dexterity save; for the game log. */
export function unseated(state: State, rng: Rng, how: Unseating): { off: boolean; logged: Logged[] } {
  const save = savingThrow(state, 'Dexterity', STAY_ON_DC, rng)
  if (save.success) {
    const text = `keeps its seat${how === 'prone' ? ', Prone' : ''}: a DC ${STAY_ON_DC} Dexterity save.`
    return { off: false, logged: [{ text, rolls: save.rolls }] }
  }
  state.prone = true
  return { off: true, logged: [{ text: `falls off its mount, Prone: a failed DC ${STAY_ON_DC} Dexterity save.`, rolls: save.rolls }] }
}
