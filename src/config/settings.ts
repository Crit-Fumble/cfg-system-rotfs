/**
 * The Realms of the Fifth System system's world settings (@crit-fumble/core-engine/types/settings), on its own tab of World
 * Settings, as dnd5e's are under its namespace in Foundry: the options the SRD 5.2.1 names, and what
 * it leaves to the Game Master. A rule the SRD states is played, with no setting to turn it off; a
 * variant from outside the SRD is not offered.
 *
 * - A monster's Hit Points: the stat block's number, or rolled from its dice, never both (Monsters,
 *   "Hit Points").
 * - Initiative scores instead of rolls: a monster's ("Initiative"), or everyone's (Rules Glossary,
 *   "Initiative"): 10 and the Initiative modifier, 5 more with Advantage and 5 less with
 *   Disadvantage, as one surprised has.
 * - How many creatures share a 5-foot square while exploring, by size (rules/movement/walking.ts).
 * - A low obstacle in a Long Jump: a DC 10 Strength (Athletics) check to clear it, at the Game Master's option (rules/movement/jumping.ts).
 */
import type { SettingField } from '@crit-fumble/core-engine/types/settings'
import { settingOf } from '@crit-fumble/core-engine/utils/settings'
import type { Size } from '../types/movement.ts'
import { SIZES } from './sizes.ts'

export const SRD52_SETTING = {
  monsterHitPoints: 'srd52.monsterHitPoints',
  initiativeScores: 'srd52.initiativeScores',
  jumpObstacles: 'srd52.jumpObstacles',
} as const

/** The setting for how many creatures of a size share a square. */
export const squareShareKey = (size: Size): string => `srd52.squareShare.${size.toLowerCase()}`

/** The sizes whose space is more than a square, each square of which they fill. */
export const LARGER: readonly Size[] = ['Large', 'Huge', 'Gargantuan']

const SHARES = [{ value: '4', label: 'Four, cramped' }, { value: '2', label: 'Two' }, { value: '1', label: 'One: it has the square to itself' }]

export const SETTINGS: readonly SettingField[] = [
  {
    key: SRD52_SETTING.monsterHitPoints, group: 'Monsters', label: 'A monster\'s Hit Points',
    hint: 'A stat block gives its Hit Points as a number and the dice it averages: the SRD uses either, never both. ' +
      'Rolled, each creature rolls its own as it comes onto a map.',
    choices: [{ value: 'average', label: 'The number given' }, { value: 'rolled', label: 'Rolled from its dice' }], default: 'average',
  },
  {
    key: SRD52_SETTING.initiativeScores, group: 'Initiative', label: 'Initiative scores instead of rolls',
    hint: 'The SRD lets a Game Master use Initiative scores instead of rolling: 10 plus the Initiative modifier, 5 less for one surprised.',
    choices: [
      { value: 'none', label: 'Everyone rolls' }, { value: 'monsters', label: 'Monsters use their scores' },
      { value: 'everyone', label: 'Everyone uses their score' },
    ],
    default: 'none',
  },
  {
    key: SRD52_SETTING.jumpObstacles, group: 'Jumping', label: 'A low obstacle in a Long Jump',
    hint: 'The SRD leaves it to the Game Master: a DC 10 Strength (Athletics) check to clear a low obstacle, such as a hedge or a low wall, '
      + 'or one hits it. Here a low obstacle is clutter or a prop in a square leapt over, and one who hits it stops in the square before it.',
    choices: [{ value: 'none', label: 'No check' }, { value: 'check', label: 'DC 10 Strength (Athletics)' }], default: 'none',
  },
  // A size of one square shares it as its setting says while exploring; Large and larger fill every square of their space (owner,
  // 2026-11-28: the SRD's Space, Large 2 by 2), so share none.
  ...SIZES.filter(size => !LARGER.includes(size)).map(size => ({
    key: squareShareKey(size), group: 'Sharing a 5-foot square while exploring', label: `${size} creatures to a square`,
    hint: size === 'Tiny'
      ? 'The SRD fits four Tiny creatures in a 5-foot square.'
      : `The SRD gives a ${size} creature its own square, and another's space is Difficult Terrain to move through; a cramped square shared while ` +
        `exploring is the Game Master's call. In a fight the SRD's rule holds. Mixed sizes share the square's room: a ${size} creature of two to a ` +
        'square takes half of it.',
    choices: SHARES, default: '4',
  })),
]

/** What one of the 5e settings is set to among a world's, or its default. */
export const setting = (settings: Readonly<Record<string, string>>, key: string): string => settingOf(SETTINGS, settings, key)
