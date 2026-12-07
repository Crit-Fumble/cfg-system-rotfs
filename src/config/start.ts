/**
 * The character creation options a Starting Scene sets in the 5e system, from "Character Creation"
 * in the SRD 5.2.1. Step 3, Generate Your Scores, gives three ways to the six ability scores; a
 * scene may allow the Standard Array and the Point Cost, and Random Generation is not offered.
 * Characters start at Level 1. Choose Starting Equipment gives each class and
 * background a choice of gear or coins; a scene may leave the choice to the player or make it.
 * The species, classes and backgrounds a scene allows join these with the SRD's data.
 */
import type { OptionField } from '@crit-fumble/core-engine/types/system/info'

export const START_FIELDS: readonly OptionField[] = [
  {
    id: 'scores', label: 'Ability scores', kind: 'many', min: 1, default: ['standard-array', 'point-cost'],
    choices: [{ id: 'standard-array', label: 'Standard Array' }, { id: 'point-cost', label: 'Point Cost' }],
  },
  { id: 'level', label: 'Starting level', kind: 'one', default: '1', choices: [{ id: '1', label: 'Level 1' }] },
  {
    id: 'equipment', label: 'Starting equipment', kind: 'one', default: 'choice',
    choices: [{ id: 'choice', label: 'gear or coins, as the player chooses' }, { id: 'gear', label: 'gear' }, { id: 'coins', label: 'coins' }],
  },
]
