/**
 * The SRD's stat blocks as creatures take them (config/data/monsters.json): each offered to a Game Master
 * by its name and a line about it, its Speeds filling the creature's own; a creature's state in play
 * made from one, at its average Hit Points. A creature given none fights as the SRD's Commoner.
 */
import { pictureOf } from '../../config/sprites.ts'
import type { CreatureKind } from '@crit-fumble/core-engine/types/creature'
import type { OwnSpeeds } from '@crit-fumble/core-engine/types/movement'
import type { StatBlockSummary } from '@crit-fumble/core-engine/types/system/info'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { CreatureRules } from '@crit-fumble/core-engine/types/system/system'
import { monsterUuid } from './actors.ts'
import { MONSTERS } from '../../config/compendium.ts'
import { setting, SRD52_SETTING } from '../../config/settings.ts'
import type { State } from '../../types/state.ts'
import { creatureStateOf } from '../character/state.ts'

const OWN_WAYS = ['climb', 'swim', 'fly', 'burrow'] as const
const DEFAULT_BLOCK = 'commoner'
/** The kind of creature a stat block's type makes: a Beast an animal, a Humanoid an NPC, any other a monster. */
const kindOf = (type: string): CreatureKind => (type === 'Beast' ? 'animal' : type === 'Humanoid' ? 'npc' : 'monster')

export const creatures: CreatureRules<State> = {
  blocks: MONSTERS.map(({ id, name, size, type, cr, crText, ac, hp, speed }): StatBlockSummary => {
    const speeds: OwnSpeeds = {}
    for (const way of OWN_WAYS) if (speed[way]) speeds[way] = speed[way]
    const about = `${size} ${type}, CR ${crText}, AC ${ac}, HP ${hp.average}`
    return {
      id, name, about, speed: speed.walk, speeds, type, challenge: cr, challengeText: crText, kind: kindOf(type), uuid: monsterUuid(id),
      picture: pictureOf(id, name, type),
    }
  }),
  state(statBlock, made = {}) {
    const block = MONSTERS.find(each => each.id === statBlock) ?? MONSTERS.find(each => each.id === DEFAULT_BLOCK)!
    const state = creatureStateOf(block, made.speeds)
    // Monsters, "Hit Points": the number given, or the dice in its parentheses rolled; never both.
    if (made.rng && made.settings && setting(made.settings, SRD52_SETTING.monsterHitPoints) === 'rolled' && block.hp.dice) {
      const rolled = Math.max(1, rollKnown(block.hp.dice, made.rng).total)
      state.hp = { value: rolled, max: rolled }
    }
    return state
  },
}
