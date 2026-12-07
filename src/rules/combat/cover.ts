/**
 * Cover, as the SRD's Rules Glossary and its Combat chapter have it: Half Cover (+2 to AC and Dexterity saving throws),
 * Three-Quarters Cover (+5), and Total Cover (can't be targeted directly), from an attack's or an effect's side only, the
 * most protective degree alone. The engine measures how much of a target what stands between cuts off from where an
 * attack or an effect comes (Aimed.cover): at least half of it is Half Cover, at least three quarters Three-Quarters
 * Cover, and all of it Total Cover (owner, 2026-11-27). Other creatures in the way give at most Half Cover, as the SRD's
 * example has a creature give (owner, 2026-11-28). A Game Master's token HUD sets any degree instead, as dnd5e's cover
 * status effects, whatever the way.
 */
import type { Cover } from '@crit-fumble/core-engine/types/cover'
import type { EveryOf } from '@crit-fumble/core-engine/types/lists'
import type { State } from '../../types/state.ts'
import type { CoverId } from '../../types/combat.ts'

const coverIds = ['half-cover', 'three-quarters-cover', 'total-cover'] as const
export const COVER_IDS: EveryOf<CoverId, typeof coverIds> = coverIds

/** Each degree: its name, its token HUD button's Board Game Icons name, and what it adds to AC and Dexterity saving throws. */
export const COVER: Readonly<Record<CoverId, { name: string; icon: string; bonus: number }>> = {
  'half-cover': { name: 'Half Cover', icon: 'structure_wall', bonus: 2 },
  'three-quarters-cover': { name: 'Three-Quarters Cover', icon: 'structure_gate', bonus: 5 },
  'total-cover': { name: 'Total Cover', icon: 'structure_house', bonus: 0 },
}
/** The least share cut off for each degree, most protective first. */
const LEAST_SHARE: readonly [CoverId, number][] = [['total-cover', 1], ['three-quarters-cover', 0.75], ['half-cover', 0.5]]

export const isCover = (id: string): id is CoverId => (COVER_IDS as readonly string[]).includes(id)

/** The degree a share cut off gives, or none. */
const degreeOf = (share: number): CoverId | null => LEAST_SHARE.find(([, least]) => share >= least)?.[0] ?? null

/**
 * The degree of cover a target has from where an attack or an effect comes: the one a Game Master set, or as measured, the
 * more protective of what blocks sight's and the creatures' in the way, theirs at most Half Cover; null for none.
 */
export function coverOf(target: { state: State | null; cover?: Cover }): CoverId | null {
  if (target.state?.cover) return target.state.cover
  const blocked = degreeOf(target.cover?.blocked ?? 0)
  const bodies = degreeOf(target.cover?.bodies ?? 0) ? 'half-cover' : null
  return blocked ?? bodies
}

/** What a degree of cover adds to AC and Dexterity saving throws, and its name, to tell; null for none or Total Cover. */
export function coverBonus(cover: CoverId | null): { name: string; bonus: number } | null {
  return cover && cover !== 'total-cover' ? COVER[cover] : null
}

/** A Game Master sets a degree of cover on a creature, whatever the way, or takes it away: what the game log says, or null. */
export function setCover(state: State, id: CoverId, on: boolean): string | null {
  if ((state.cover === id) === on) return null
  state.cover = on ? id : null
  return on ? `is behind ${COVER[id].name}.` : `is no longer behind ${COVER[id].name}.`
}
