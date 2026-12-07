/**
 * A stat block's entry read as what it does, where its text says it plainly: an attack roll (melee,
 * ranged or either, its bonus, reach and range, and each damage it deals on a hit), a saving throw
 * (its ability and DC), how often it may be used ("Recharge 5–6", "3/Day"), and a Multiattack's
 * attacks by name and count. Anything else stays text for a Game Master.
 */
import type { MonsterAction, MonsterAttack } from '../../src/types/sources.ts'

const COUNTS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const ATTACK = /^(Melee or Ranged|Melee|Ranged) Attack Roll: ([+−-]\d+)(?: to hit)?(?: \([^)]*\))?,/
const DAMAGE = /(\d+) \((\d+d\d+(?: [+−–-] \d+)?)\) (\w+) damage/g
const FLAT_DAMAGE = /^Hit: (\d+) (\w+) damage/
const SAVE = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+)/

/** An attack roll as the entry's text has it, or null for an entry that is not one. */
function attackOf(text: string): MonsterAttack | null {
  const rolled = ATTACK.exec(text)
  if (!rolled) return null
  const kind = rolled[1] === 'Melee' ? 'melee' : rolled[1] === 'Ranged' ? 'ranged' : 'melee-or-ranged'
  const hitAt = text.indexOf('Hit:')
  const hitText = hitAt < 0 ? '' : text.slice(hitAt).split(/ Miss: | Hit or Miss: /)[0]!
  // A damage dealt only on a condition ("... damage if the attack roll had Advantage") stays in the rider.
  const always = (found: RegExpMatchArray, index: number): boolean =>
    index === 0 || !/^\s*(if|against|when|while|instead|to a)\b/.test(hitText.slice(found.index! + found[0].length))
  const hit: MonsterAttack['hit'] = [...hitText.matchAll(DAMAGE)].filter(always).map(found => ({
    average: Number(found[1]), dice: found[2]!.replace(/[−–]/, '-'), type: found[3]!,
  }))
  const flat = hit.length ? null : FLAT_DAMAGE.exec(hitText)
  if (flat) hit.push({ average: Number(flat[1]), dice: null, type: flat[2]! })
  const range = /range (\d+)(?:\/(\d+))? (?:ft|feet)/.exec(text)
  const reach = /reach (\d+) (?:ft|feet)/.exec(text)
  // What a hit does beyond its damage: the rest of its sentence and any after it.
  const firstDamage = hitText.search(/damage/)
  const rider = firstDamage < 0 ? null : hitText.slice(firstDamage + 'damage'.length).replace(/^[.,]\s*/, '').trim() || null
  return {
    kind, bonus: Number(rolled[2]!.replace('−', '-')),
    ...(reach ? { reach: Number(reach[1]) } : {}),
    ...(range ? { range: { normal: Number(range[1]), ...(range[2] ? { long: Number(range[2]) } : {}) } } : {}),
    hit, rider,
  }
}

/** An entry: its name, without how often it may be used, which is kept apart, and what its text says it does. */
export function actionOf(fullName: string, text: string): MonsterAction {
  const often = /\s*\((Recharge [^)]+|\d+\/Day[^)]*)\)$/.exec(fullName)
  const name = often ? fullName.slice(0, often.index) : fullName
  const attack = attackOf(text)
  const save = attack ? null : SAVE.exec(text)
  return {
    name, text,
    ...(attack ? { attack } : {}),
    ...(save ? { save: { ability: save[1]!, dc: Number(save[2]) } } : {}),
    ...(often?.[1]!.startsWith('Recharge') ? { recharge: often[1]!.replace('Recharge ', '') } : {}),
    ...(often && !often[1]!.startsWith('Recharge') ? { uses: often[1]! } : {}),
  }
}

/**
 * A Multiattack's attacks, by the names of the creature's actions and how many of each: "makes two
 * Claw attacks and one Bite attack", "makes three Rend attacks". A choice ("using Scimitar and
 * Pistol in any combination") is the first named that many times. Null where none is named.
 */
export function multiattackOf(text: string, actions: readonly MonsterAction[]): { name: string; count: number }[] | null {
  const names = actions.filter(action => action.attack).map(action => action.name)
  const found: { name: string; count: number }[] = []
  for (const each of text.matchAll(/(one|two|three|four|five|six) ([A-Z][\w’' -]*?) attacks?\b/g)) {
    // A choice, "two Javelin or Morningstar attacks", is its first that the creature has.
    const choices = each[2]!.split(' or ').map(choice => choice.trim().toLowerCase())
    const name = names.find(known => choices.includes(known.toLowerCase()))
    if (name) found.push({ name, count: COUNTS[each[1]!]! })
  }
  if (found.length) return found
  const count = /makes (one|two|three|four|five|six) attacks/.exec(text)
  const first = names.find(name => text.includes(name))
  return count && first ? [{ name: first, count: COUNTS[count[1]!]! }] : null
}
