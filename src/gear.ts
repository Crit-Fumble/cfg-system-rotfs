/**
 * What a character or a creature carries in the Realms of the Fifth System system, and what it holds and wears,
 * as the SRD's rules give it:
 *
 * - Two hands: a weapon in the main hand or the off hand, a Two-Handed one in both, and a Versatile
 *   one in both dealing its larger die. A Shield is held in the off hand.
 * - One weapon is drawn or stowed a round, free (the object interaction), and one more with the
 *   Attack action ("Equipping and Unequipping Weapons"). A Shield takes the Utilize action, at once.
 *   Armor takes 1, 5 or 10 minutes to put on (Light, Medium, Heavy) and 1, 1 or 5 to take off, and the
 *   character does nothing else and stays where it is until it is done; Mage Armor ends as it does.
 *   Anyone may wear armor or hold a Shield (Armor Training): in armor it lacks training with it has
 *   Disadvantage on D20 Tests with Strength or Dexterity and cannot cast spells, and a Shield it lacks
 *   training with gives no Armor Class. It comes in wearing only what it is trained in.
 * - Armor Class is the worn armor's, with the Dexterity modifier as far as its category allows, or 10
 *   plus Dexterity (or Unarmored Defense) without; a Shield, trained with, adds 2. Heavy armor whose Strength score
 *   the character lacks costs it 10 feet of Speed.
 * - Attack is made with the weapon in the main hand, or an Unarmed Strike with none: a melee attack
 *   in reach, beyond it a thrown one or a shot, with Disadvantage at long range, or with a Heavy
 *   weapon when its Strength (melee) or Dexterity (ranged) score is under 13. A thrown weapon and a
 *   piece of ammunition are used up; picking them up again is not played.
 * - An Off-Hand Attack, the Bonus Action, follows an Attack with a Light weapon, with a different
 *   Light weapon in the off hand, and adds no ability modifier to its damage unless it is negative or
 *   the Two-Weapon Fighting feat adds it.
 * - A creature's weapons are its stat block's attacks named for an SRD weapon, made at the stat
 *   block's numbers, its first in hand; its other attacks (a Bite) need no hand. Its ammunition and
 *   thrown weapons are not counted.
 */
import type { GearItemView, GearPlaceView, GearView } from '@crit-fumble/core-engine/types/gear'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import { proficientByText, resolveItem, trainedByText, withoutNote } from './choices.ts'
import { isLight, lit } from './lights.ts'
import { EQUIPMENT } from './compendium.ts'
import type { ArmorData, WeaponData } from './types/sources.ts'
import { diceOf, type Attack, type State } from './state.ts'

type Range = { normal: number; long: number }

/** A weapon as play needs it, from the SRD's equipment table, and for a creature its stat block's attack with it. */
export type Weapon = {
  name: string
  kind: 'Melee' | 'Ranged'
  dice: string
  /** The die it deals held in both hands, when it is Versatile. */
  versatile: string | null
  type: string
  light: boolean
  heavy: boolean
  finesse: boolean
  twoHanded: boolean
  /** Its reach in feet, a melee weapon's. */
  reach: number | null
  thrown: Range | null
  ammunition: (Range & { kind: string }) | null
  proficient: boolean
  statBlock?: Attack
  /** Its category, for a Monk's weapons, and its mastery property. */
  category?: 'Simple' | 'Martial'
  mastery?: string
}

/** Armor as play needs it: its category, its base Armor Class, how much Dexterity adds, the Strength it needs, and whether the character is trained in it. */
export type Armor = { category: ArmorData['category']; base: number; addsDex: boolean; dexMost: number | null; strength: number; trained: boolean }

/** Something carried: its name as the sheet gives it, how many, and what it is if it is a weapon or armor. */
export type Carried = { name: string; count: number; weapon?: Weapon; armor?: Armor }

/** What is in each hand, by its name, and whether the main hand's weapon is held in both. */
export type Hands = { main: string | null; off: string | null; both: boolean }

/** Putting armor or a Shield on (`on`) or taking it off, with the rounds that takes still, and whether it keeps the character still. */
export type Busy = { item: string; on: boolean; roundsLeft: number; still: boolean }

/** The verb id of the Attack action, which lets one more weapon be drawn or stowed the round it is taken. */
export const ATTACK = 'attack'
const ROUNDS_PER_MINUTE = 10
/** "Armor", Donning and Doffing: minutes to put on and to take off, by category. */
const DON_MINUTES: Readonly<Record<string, readonly [number, number]>> = { Light: [1, 1], Medium: [5, 1], Heavy: [10, 5] }
const SHIELD_BONUS = 2
const UNARMORED_BASE = 10
/** "Heavy": the score a Heavy weapon's attack needs to be made without Disadvantage. */
const HEAVY_SCORE = 13
/** Heavy armor's Strength requirement unmet costs this many feet of Speed. */
const HEAVY_ARMOR_SLOW = 10
const FEET_PER_SQUARE = 5
const PLACE_LABEL: Readonly<Record<string, string>> = { main: 'Main hand', off: 'Off hand', both: 'Both hands', worn: 'Worn' }
export const SHIELD = 'Shield'

const rangeOf = (text: string | undefined): Range | null => {
  const found = text ? /Range (\d+)\/(\d+)/.exec(text) : null
  return found ? { normal: Number(found[1]), long: Number(found[2]) } : null
}

/** A weapon from the SRD's table, for a character proficient with it or not. */
export function weaponOf(data: WeaponData, proficient: boolean): Weapon {
  const has = (name: string): boolean => data.properties.some(each => each.startsWith(name))
  const ammo = data.properties.find(each => each.startsWith('Ammunition'))
  const range = rangeOf(ammo)
  return {
    name: data.name, kind: data.kind, dice: data.damage, type: data.damageType,
    versatile: /Versatile \((\d+d\d+)\)/.exec(data.properties.join(' '))?.[1] ?? null,
    light: has('Light'), heavy: has('Heavy'), finesse: has('Finesse'), twoHanded: has('Two-Handed'),
    reach: data.kind === 'Melee' ? (has('Reach') ? 10 : FEET_PER_SQUARE) : null,
    thrown: rangeOf(data.properties.find(each => each.startsWith('Thrown'))),
    ammunition: ammo && range ? { ...range, kind: /;\s*([^)]+)\)/.exec(ammo)?.[1] ?? '' } : null,
    proficient, category: data.category, mastery: data.mastery,
  }
}

function armorOf(data: ArmorData, trained: boolean): Armor {
  return {
    category: data.category, base: Number(/\d+/.exec(data.armorClass)?.[0] ?? 0), addsDex: /Dex/.test(data.armorClass),
    dexMost: Number(/max (\d+)/.exec(data.armorClass)?.[1]) || null, strength: Number(/Str (\d+)/.exec(data.strength)?.[1] ?? 0), trained,
  }
}

/** What a character carries, from its sheet's equipment, the same things put together: weapons and armor read from the SRD's table. */
export function carriedOf(equipment: readonly { name: string; count: number }[], weapons: string, armorTraining: string): Carried[] {
  const byName = new Map<string, Carried>()
  for (const { name, count } of equipment) {
    const kept = byName.get(name)
    if (kept) {
      kept.count += count
      continue
    }
    const found = resolveItem({ name: withoutNote(name), count, note: null })
    byName.set(name, {
      name, count,
      ...(found && 'weapon' in found ? { weapon: weaponOf(found.weapon, proficientByText(weapons, found.weapon)) } : {}),
      ...(found && 'armor' in found ? { armor: armorOf(found.armor, trainedByText(armorTraining, found.armor)) } : {}),
    })
  }
  return [...byName.values()]
}

/**
 * Something given to carry, by its name: a weapon or armor of the SRD's table read from it, with the
 * training a character's sheet gave it, or for a creature, which has none, as one it is trained in.
 */
export function givenItem(name: string, count: number, training: { weapons: string; armor: string } | null): Carried {
  if (training) return carriedOf([{ name, count }], training.weapons, training.armor)[0]!
  const found = resolveItem({ name: withoutNote(name), count, note: null })
  return {
    name, count,
    ...(found && 'weapon' in found ? { weapon: weaponOf(found.weapon, true) } : {}),
    ...(found && 'armor' in found ? { armor: armorOf(found.armor, true) } : {}),
  }
}

/** What a character starts with on and in hand: its armor, its Shield, and its kit's first weapon that fits beside them. */
export function startOn(gear: readonly Carried[]): { worn: string | null; hands: Hands } {
  const worn = gear.find(item => item.armor && item.armor.category !== SHIELD && item.armor.trained)?.name ?? null
  const shield = gear.some(item => item.armor?.category === SHIELD && item.armor.trained)
  const weapon = gear.find(item => item.weapon && !(shield && item.weapon.twoHanded))
  return { worn, hands: { main: weapon?.name ?? null, off: shield ? SHIELD : null, both: Boolean(weapon?.weapon?.twoHanded) } }
}

const itemNamed = (state: State, name: string | null): Carried | undefined => (name === null ? undefined : state.gear.find(each => each.name === name))

/** The weapon in a hand, if a weapon is there. */
export const weaponIn = (state: State, hand: 'main' | 'off'): Carried | undefined => {
  const item = itemNamed(state, state.hands[hand])
  return item?.weapon ? item : undefined
}

/** Whether the armor it wears gives Disadvantage on Dexterity (Stealth) checks, as the SRD's Armor table says. */
export const stealthHindered = (state: State): boolean =>
  state.worn !== null && EQUIPMENT.armor.some(armor => armor.name === state.worn && armor.stealth === 'Disadvantage')

/** Works out what its gear gives it: its Armor Class (a character's), and the Speed Heavy armor costs it. */
export function fit(state: State): void {
  const armor = itemNamed(state, state.worn)?.armor
  // Armor Training: a Shield's Armor Class only for one trained with it.
  const shield = state.hands.off === SHIELD && itemNamed(state, SHIELD)?.armor?.trained !== false
  state.armorSlow = armor && armor.category === 'Heavy' && state.scores.strength < armor.strength ? HEAVY_ARMOR_SLOW : 0
  // Shield of Faith's and the like's bonuses, on any creature's Armor Class.
  const bonus = state.effects.reduce((sum, effect) => sum + (effect.acBonus ?? 0), 0)
  if (state.fixedAc !== null) {
    state.ac = state.fixedAc + bonus
    return
  }
  const dex = state.dexterity
  // Mage Armor: a base of 13 and Dexterity while it wears no armor.
  const magic = armor ? [] : state.effects.flatMap(effect => (effect.baseAc ? [effect.baseAc + dex] : []))
  const ways = armor
    ? [armor.base + (armor.addsDex ? Math.min(dex, armor.dexMost ?? dex) : 0)]
    : [UNARMORED_BASE + dex, ...magic, ...(state.unarmored && (!shield || state.unarmored.withShield) ? [UNARMORED_BASE + dex + state.unarmored.extra] : [])]
  // Defense, a Fighting Style: +1 Armor Class while wearing armor.
  state.ac = Math.max(...ways) + (shield ? SHIELD_BONUS : 0) + (armor && state.features.includes('Defense') ? 1 : 0) + bonus
}

/** The weapons Shillelagh imbues. */
const SHILLELAGH_WEAPONS = ['Club', 'Quarterstaff']

/** Whether Martial Arts works now: a Monk wearing no armor and holding no Shield. */
export const martialArtsNow = (state: State): boolean => state.features.includes('Martial Arts') && state.worn === null && state.hands.off !== SHIELD

/** Whether it wears armor now (a Shield is not armor). */
export const worn = (state: State): boolean => state.worn !== null

/** Armor Training: whether the armor it wears is armor it lacks training with, which costs it its spells and its edge with Strength and Dexterity. */
export const untrainedArmor = (state: State): boolean => itemNamed(state, state.worn)?.armor?.trained === false

/** Why it cannot cast a spell now, for its armor, if it cannot. */
export const armorStopsSpells = (state: State): string | null => (untrainedArmor(state) ? 'In armor it lacks training with, it cannot cast spells.' : null)

/** A Monk's weapon: a Simple Melee weapon, or a Martial Melee one with the Light property. */
const monkWeapon = (weapon: Weapon): boolean => weapon.kind === 'Melee' && (weapon.category === 'Simple' || (weapon.category === 'Martial' && weapon.light))

/** The bigger of two damage dice, "1d4" and "1d6": by their faces, for one die each. */
const bigger = (dice: string, other: string): string => (Number(/d(\d+)/.exec(other)?.[1]) > Number(/d(\d+)/.exec(dice)?.[1]) ? other : dice)

/** Where a thing is now: the hands it is in, or worn. */
function placesNow(state: State, item: Carried): string[] {
  if (item.armor && item.armor.category !== SHIELD) return state.worn === item.name ? ['worn'] : []
  if (state.hands.main === item.name && state.hands.both) return ['both']
  return (['main', 'off'] as const).filter(hand => state.hands[hand] === item.name)
}

/** What the character is busy with, in words: "putting on Chain Mail". */
export const doing = (busy: Busy): string =>
  (busy.item === SHIELD ? `${busy.on ? 'taking up' : 'setting down'} a Shield` : `${busy.on ? 'putting on' : 'taking off'} ${busy.item}`)

/** Where a thing may go, and why not now. */
function placesFor(state: State, item: Carried): GearPlaceView[] {
  const busy = state.busy?.still ? `Busy ${doing(state.busy)}.` : undefined
  const place = (id: string, why?: string): GearPlaceView => ({ id, label: PLACE_LABEL[id]!, ...((busy ?? why) ? { unavailable: busy ?? why } : {}) })
  const { armor, weapon } = item
  if (armor?.category === SHIELD) {
    const why = state.hands.both ? 'A weapon is held in both hands.'
      : state.hands.off && state.hands.off !== SHIELD ? 'Stow the off-hand weapon first.' : undefined
    return [place('off', why)]
  }
  if (armor) {
    const other = state.worn && state.worn !== item.name ? `Take off the ${state.worn} first.` : undefined
    return [place('worn', other)]
  }
  const shielded = state.hands.off === SHIELD ? 'The Shield is in the off hand.' : undefined
  // A light is held in one hand, as a weapon is drawn (lights.ts).
  if (!weapon) return isLight(item.name) ? [place('main'), place('off', shielded)] : []
  if (weapon.twoHanded) return [place('both', shielded)]
  return [place('main'), place('off', shielded), ...(weapon.versatile ? [place('both', shielded)] : [])]
}

/** What a thing is, in a few words, for the Inventory. */
function aboutOf(item: Carried): string {
  const { weapon, armor } = item
  if (weapon) {
    const traits = [weapon.light && 'Light', weapon.finesse && 'Finesse', weapon.heavy && 'Heavy', weapon.twoHanded && 'Two-Handed',
      weapon.versatile && `Versatile (${weapon.versatile})`, weapon.reach === 10 && 'Reach', weapon.thrown && 'Thrown', weapon.ammunition && 'Ammunition']
    return [`${weapon.dice} ${weapon.type}`, ...traits.filter(Boolean)].join(', ')
  }
  if (armor?.category === SHIELD) return '+2 Armor Class'
  if (armor) return `${armor.category} armor, AC ${armor.base}${armor.addsDex ? ` + Dex${armor.dexMost ? ` (max ${armor.dexMost})` : ''}` : ''}`
  return ''
}

/** What it carries, and where each thing is, for whoever drives it. */
export function gearView(state: State): GearView {
  const items = state.gear.map((item): GearItemView => ({
    name: item.name, count: item.count, about: aboutOf(item), at: placesNow(state, item), places: placesFor(state, item),
    ...(item.weapon ? { kind: 'weapon' as const } : item.armor ? { kind: 'worn' as const } : {}),
  }))
  const busy = state.busy
  return { items, busy: busy ? { text: doing(busy).replace(/^./, first => first.toUpperCase()), item: busy.item, roundsLeft: busy.roundsLeft } : null }
}

/** The hands after a weapon is put in a place, or stowed with null. */
function handsAfter(state: State, item: Carried, place: string | null): Hands {
  const next = { ...state.hands }
  const single = item.count < 2
  if (place === null || place === 'both' || single) {
    if (next.main === item.name) Object.assign(next, { main: null, both: false })
    if (next.off === item.name) next.off = null
  }
  if (place === 'main') Object.assign(next, { main: item.name, both: false })
  if (place === 'off') next.off = item.name
  if (place === 'both') Object.assign(next, { main: item.name, off: null, both: true })
  // Filling the off hand takes the main hand's weapon out of both hands; a Two-Handed one is stowed.
  if (place === 'off' && next.both) Object.assign(next, weaponIn(state, 'main')?.weapon?.twoHanded ? { main: null, both: false } : { both: false })
  return next
}

/** How many weapons are drawn or stowed going from one grip to another: a weapon moved from hand to hand is neither. */
function handled(before: Hands, after: Hands): number {
  const count = (hands: Hands): Map<string, number> => {
    const counted = new Map<string, number>()
    for (const name of [hands.main, hands.off]) if (name && name !== SHIELD) counted.set(name, (counted.get(name) ?? 0) + 1)
    return counted
  }
  const was = count(before)
  const is = count(after)
  return [...new Set([...was.keys(), ...is.keys()])].reduce((sum, name) => sum + Math.abs((was.get(name) ?? 0) - (is.get(name) ?? 0)), 0)
}

/** Puts something it carries in a place, or stows it with null, as fast as the rules allow; `selected` says whether it takes the Attack action this round. */
export function equip(state: State, name: string, place: string | null, selected: readonly string[]): { logged: Logged[] } | { refused: string } {
  const item = itemNamed(state, name)
  if (!item) return { refused: `It carries no ${name}.` }
  const busy = state.busy
  if (busy?.item === name) {
    state.busy = null
    return { logged: [{ text: `stops ${doing(busy)}.` }] }
  }
  if (busy?.still) return { refused: `It is busy ${doing(busy)}.` }
  const now = placesNow(state, item)
  if (place === null ? now.length === 0 : now.length === 1 && now[0] === place) return { logged: [] }
  const offered = place === null ? undefined : placesFor(state, item).find(each => each.id === place)
  if (place !== null && !offered) return { refused: `${name} cannot go there.` }
  if (offered?.unavailable) return { refused: offered.unavailable }
  if (item.armor) {
    if (busy) return { refused: `It is busy ${doing(busy)}.` }
    const shield = item.armor.category === SHIELD
    const minutes = shield ? 0 : DON_MINUTES[item.armor.category]![place === null ? 1 : 0]
    state.busy = { item: name, on: place !== null, roundsLeft: shield ? 1 : minutes * ROUNDS_PER_MINUTE, still: !shield }
    if (!shield) return { logged: [{ text: `starts ${doing(state.busy)}, which takes ${minutes} minute${minutes === 1 ? '' : 's'}.` }] }
    // A Shield is taken up or set down with the Utilize action, at once; it keeps the Action spent for the turn.
    state.hands = { ...state.hands, off: place !== null ? SHIELD : null }
    fit(state)
    return { logged: [{ text: place !== null ? 'takes up a Shield.' : 'sets down a Shield.' }] }
  }
  const after = handsAfter(state, item, place)
  if (lit(state, name) && after.main !== name && after.off !== name) return { refused: `Douse the ${name} first.` }
  const handling = handled(state.hands, after)
  const free = 1 + (selected.includes(ATTACK) ? 1 : 0) - state.handled
  if (handling > free) return { refused: 'One weapon is drawn or stowed a round, and one more with the Attack action.' }
  state.handled += handling
  state.hands = after
  const where = place === 'both' ? 'both hands' : `the ${PLACE_LABEL[place ?? 'main']!.toLowerCase()}`
  return { logged: [{ text: place === null ? `stows a ${name}.` : `holds a ${name} in ${where}.` }] }
}

/** The round is over: a weapon may be drawn again, and armor or a Shield being put on or taken off is a round nearer done. */
export function gearRound(state: State): Logged[] {
  state.handled = 0
  state.attacked = null
  const busy = state.busy
  if (!busy) return []
  busy.roundsLeft -= 1
  if (busy.roundsLeft > 0) return []
  state.busy = null
  if (busy.item === SHIELD) return []
  state.worn = busy.on ? busy.item : null
  // Mage Armor ends as its target dons armor.
  const magic = busy.on ? state.effects.filter(effect => effect.baseAc) : []
  state.effects = state.effects.filter(effect => !magic.includes(effect))
  fit(state)
  return [{ text: `${busy.on ? 'puts on' : 'takes off'} ${busy.item}.${magic.map(effect => ` Its ${effect.name} ends.`).join('')}` }]
}

/** How far a weapon reaches, in squares: its reach, or the long range it is thrown or shot to. */
export function weaponReach(weapon: Weapon): number {
  const block = weapon.statBlock
  const feet = block ? Math.max(block.reach ?? 0, block.range?.long ?? block.range?.normal ?? 0)
    : Math.max(weapon.reach ?? 0, weapon.thrown?.long ?? 0, weapon.ammunition?.long ?? 0)
  return feet / FEET_PER_SQUARE
}

/** What a weapon shoots that is left: none for one shot with ammunition it has none of. */
const ammunitionFor = (state: State, weapon: Weapon): Carried | undefined =>
  weapon.ammunition ? state.gear.find(each => each.count > 0 && each.name.toLowerCase().startsWith(weapon.ammunition!.kind.toLowerCase())) : undefined

/** Why a weapon cannot be used now, if it cannot: no ammunition left for it. */
export const outOf = (state: State, weapon: Weapon): string | null =>
  weapon.ammunition && !weapon.statBlock && !ammunitionFor(state, weapon) ? `No ${weapon.ammunition.kind}s left.` : null

/**
 * The attack a weapon in a hand makes on a target this many squares away: melee in reach, else
 * thrown or shot; with why it has Disadvantage, and what it uses up once made. Null when it cannot
 * reach, or has nothing to shoot.
 */
export function attackIn(state: State, hand: 'main' | 'off', squares: number): { attack: Attack; disadvantage: string | null; spend(): void } | null {
  const item = weaponIn(state, hand)
  const weapon = item?.weapon
  if (!item || !weapon) return null
  const block = weapon.statBlock
  const reach = (block ? block.reach : weapon.reach) ?? 0
  const range = block ? (block.range ? { normal: block.range.normal, long: block.range.long ?? block.range.normal } : null)
    : (weapon.ammunition ?? weapon.thrown)
  const melee = reach > 0 && squares * FEET_PER_SQUARE <= reach
  if (!melee && (!range || squares * FEET_PER_SQUARE > range.long)) return null
  if (!melee && outOf(state, weapon)) return null
  const long = !melee && range !== null && squares * FEET_PER_SQUARE > range.normal
  const offHand = hand === 'off'
  let attack: Attack
  if (block) {
    // A stat block's damage adds the creature's modifier, which its attack bonus holds with its Proficiency Bonus.
    const mod = block.bonus - state.proficiencyBonus
    const dropped = offHand && mod > 0 && !state.twoWeaponFighting ? mod : 0
    attack = { ...block, damage: block.damage.map((part, index) => (index === 0 ? { ...part, flat: part.flat - dropped } : part)) }
  } else {
    // A Monk's Martial Arts: its Dexterity if better, and its Martial Arts die if bigger, with a Monk weapon.
    const monk = martialArtsNow(state) && monkWeapon(weapon)
    const dexterous = weapon.finesse || monk
    // Shillelagh: a Club or Quarterstaff by its spellcasting ability, with a d8.
    const shillelagh = melee && SHILLELAGH_WEAPONS.includes(weapon.name) && state.effects.some(effect => effect.shillelagh) && state.casting
    const ability = weapon.kind === 'Ranged' || (dexterous && state.dexterity > state.strength) ? 'Dexterity' : 'Strength'
    const mod = shillelagh && state.casting ? state.casting.mod : ability === 'Dexterity' ? state.dexterity : state.strength
    const both = state.hands.both && hand === 'main'
    // Versatile: its larger die held in both hands in melee; thrown, its own.
    const rolled = diceOf(both && melee && weapon.versatile ? weapon.versatile : weapon.dice)
    const dice = shillelagh ? '1d8' : monk && rolled.dice ? bigger(rolled.dice, state.columns?.['Martial Arts'] ?? '1d6') : rolled.dice
    // Great Weapon Fighting: a 1 or a 2 on a two-handed melee weapon's damage die counts as a 3.
    const great = melee && (weapon.twoHanded || (both && weapon.versatile)) && state.features.includes('Great Weapon Fighting')
    const added = offHand && mod > 0 && !state.twoWeaponFighting ? 0 : mod
    // Archery: +2 to the attack rolls of Ranged weapons.
    const archery = weapon.kind === 'Ranged' && state.features.includes('Archery') ? 2 : 0
    attack = {
      id: weapon.name, name: melee || weapon.ammunition ? weapon.name : `${weapon.name} (thrown)`,
      bonus: mod + (weapon.proficient ? state.proficiencyBonus : 0) + archery,
      damage: [{ dice: dice && great ? `${dice}min3` : dice, flat: rolled.flat + added, type: weapon.type }],
      weapon: {
        ability, mod, finesseOrRanged: weapon.finesse || weapon.kind === 'Ranged',
        mastery: weapon.mastery && state.masteries?.includes(weapon.name) ? weapon.mastery : null,
      },
    }
  }
  const heavy = !block && weapon.heavy && (melee ? state.scores.strength : state.scores.dexterity) < HEAVY_SCORE
  const disadvantage = long ? 'long range' : heavy ? 'Heavy weapon' : null
  return { attack, disadvantage, spend: () => (melee || block ? undefined : useUp(state, weapon.ammunition ? ammunitionFor(state, weapon)! : item)) }
}

/** One of something carried is used up: thrown, or shot. The last of a thing gone, it leaves the hand it was in. */
function useUp(state: State, item: Carried): void {
  item.count -= 1
  if (item.count > 0) {
    if (item.count < 2 && state.hands.main === item.name && state.hands.off === item.name) state.hands = { ...state.hands, off: null }
    return
  }
  state.gear = state.gear.filter(each => each !== item)
  state.hands = {
    main: state.hands.main === item.name ? null : state.hands.main, off: state.hands.off === item.name ? null : state.hands.off,
    both: state.hands.main === item.name ? false : state.hands.both,
  }
}
