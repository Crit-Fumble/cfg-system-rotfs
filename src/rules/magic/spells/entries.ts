/**
 * A spell's SRD entry, as play reads it: whether this game plays it (config/spell-effects.ts), the verb that casts it, its
 * duration and casting time in rounds, its range in squares, and whether it wants a creature its caster sees.
 */
import { SPELLS } from '../../../config/compendium.ts'
import type { SpellData } from '../../../types/sources.ts'
import { SPELL_EFFECTS } from '../../../config/spell-effects.ts'
import { FEET_PER_SQUARE } from '../../movement/movement.ts'

const ROUNDS_PER_MINUTE = 10
const TOUCH_SQUARES = 1

export const PLAYED_SPELLS: ReadonlySet<string> = new Set(Object.keys(SPELL_EFFECTS))

export const spellNamed = (name: string): SpellData | undefined => SPELLS.find(spell => spell.name === name)

export const castId = (name: string): string => `cast:${name.toLowerCase().replaceAll(/[’' ]/g, '-')}`

/** An SRD duration in rounds: a minute is 10, an hour 600; null for one that does not run out by time. */
export function roundsOf(duration: string): number | null {
  const measured = /^(?:Up to )?(\d+) (round|minute|hour|day)s?$/i.exec(duration.trim())
  if (!measured) return /^Instantaneous$/i.test(duration.trim()) ? 0 : null
  const per = { round: 1, minute: ROUNDS_PER_MINUTE, hour: 60 * ROUNDS_PER_MINUTE, day: 24 * 60 * ROUNDS_PER_MINUTE }[measured[2]!.toLowerCase() as 'minute']
  return Number(measured[1]) * per
}

/** The cost a casting time takes: an Action, or a Bonus Action; one of a minute or more, its Action each turn (`castLong`); none for a Reaction. */
export const costOf = (castingTime: string): string | null => (/^Bonus Action/.test(castingTime) ? 'bonus' : /^Reaction/.test(castingTime) ? null : 'action')

/** A spell's range in squares: 1 for Touch, its feet for one at a distance, none for Self. */
export const squaresOf = (range: string): number | undefined =>
  /^Touch$/i.test(range) ? TOUCH_SQUARES : /^(\d+) feet$/i.exec(range) ? Number(/^(\d+)/.exec(range)![1]) / FEET_PER_SQUARE : undefined

/** Whether a spell is cast on a creature its caster sees ("one creature you can see within range", "a Humanoid you can see"). */
export const needsSight = (spell: SpellData): boolean => /\b(?:creatures?|Humanoids?|Beasts?|targets?)\b[^.]{0,40}\byou can see\b/i.test(spell.text.join(' '))
