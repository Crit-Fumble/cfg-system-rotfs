/**
 * What a character's player chooses as play goes, in the Realms of the Fifth System system (owner, 2026-11-27:
 * player choices prompt like reactions): whether to roll a 1 again by Luck, spend Heroic Inspiration or
 * a Bardic Inspiration die, roll Savage Attacker's damage twice, drop to 1 Hit Point by Relentless
 * Endurance, use Giant Ancestry's boon, or take a slot back by Arcane Recovery. Each is asked at the
 * moment it may be used, if its player says to be asked, and the engine decides (`deciding`): with
 * none deciding, each is used. Luck and Relentless Endurance are used unasked unless the player says
 * otherwise.
 */
import type { State } from '../../types/state.ts'

/** Each choice: its id, what its prompt says, and whether it is used unasked unless its player says to be asked. */
export const CHOICES = [
  { id: 'luck', label: 'Luck: roll the 1 again', always: true },
  { id: 'heroic', label: 'Heroic Inspiration: roll a die again', always: false },
  { id: 'bardic', label: 'Bardic Inspiration: add its die', always: false },
  { id: 'savage', label: 'Savage Attacker: roll the damage twice', always: false },
  { id: 'relentless', label: 'Relentless Endurance: drop to 1 Hit Point instead', always: true },
  { id: 'boon', label: 'Giant Ancestry: use its boon', always: false },
  { id: 'arcane', label: 'Arcane Recovery: a spell slot back', always: false },
] as const
type ChoiceId = (typeof CHOICES)[number]['id']

type Decider = (state: State, choice: string) => boolean
let decider: Decider | null = null

/** Whether the one with this state uses a choice now: as the engine decides, asking its player if it will; with none deciding, it does. */
export const chooses = (state: State, choice: ChoiceId): boolean => (decider ? decider(state, choice) : true)

/** Runs something with the engine deciding its players' choices. */
export function deciding<T>(decide: Decider, run: () => T): T {
  const before = decider
  decider = decide
  try {
    return run()
  } finally {
    decider = before
  }
}

/** The choices a character may face, by what it has: Bardic Inspiration and Heroic Inspiration anyone may be given. */
export function choicesOf(state: State): typeof CHOICES[number][] {
  const has = (name: string): boolean => state.features.includes(name)
  const owns: Readonly<Record<ChoiceId, boolean>> = {
    luck: has('Luck'), heroic: true, bardic: true, savage: has('Savage Attacker'), relentless: has('Relentless Endurance'),
    boon: has('Giant Ancestry'), arcane: has('Arcane Recovery'),
  }
  return CHOICES.filter(choice => owns[choice.id])
}
