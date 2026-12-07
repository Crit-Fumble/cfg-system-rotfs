/**
 * The SRD's stat blocks as a compendium pack of Actors (owner, 2026-11-28), each an `npc` in the shape
 * Foundry's system of the same rules keeps one: its abilities, Armor Class, Hit Points, Speeds, Challenge
 * Rating, type, size, skills and defenses, its stat block's words as its biography, and a prototype token
 * as large as it is. Its stat block's id stays with it under `flags.playtable`, which the rules play it by.
 */
import type { WorldDocument } from '@crit-fumble/core-engine/types/documents'
import { escapeHtml } from '@crit-fumble/core-engine/utils/text'
import { stableId } from '@crit-fumble/core-engine/utils/ids'
import type { DocumentPack } from '@crit-fumble/core-engine/types/system/system'
import { MONSTERS } from '../../config/compendium.ts'
import type { MonsterAction, MonsterData } from '../../types/sources.ts'

const MONSTERS_PACK_ID = 'srd52.monsters'

/** Foundry's size keys, and how many squares across a token of each size is. */
const SIZE: Readonly<Record<string, { key: string; squares: number }>> = {
  Tiny: { key: 'tiny', squares: 0.5 }, Small: { key: 'sm', squares: 1 }, Medium: { key: 'med', squares: 1 },
  Large: { key: 'lg', squares: 2 }, Huge: { key: 'huge', squares: 3 }, Gargantuan: { key: 'grg', squares: 4 },
}
const SKILL_KEYS: Readonly<Record<string, string>> = {
  Acrobatics: 'acr', 'Animal Handling': 'ani', Arcana: 'arc', Athletics: 'ath', Deception: 'dec', History: 'his', Insight: 'ins',
  Intimidation: 'itm', Investigation: 'inv', Medicine: 'med', Nature: 'nat', Perception: 'prc', Performance: 'prf', Persuasion: 'per',
  Religion: 'rel', 'Sleight of Hand': 'slt', Stealth: 'ste', Survival: 'sur',
}
/** Foundry's token dispositions: a monster is hostile, an animal or a person neutral, until a Game Master says otherwise. */
const HOSTILE = -1
const NEUTRAL = 0

/** The Actor id a stat block has in the pack, the same every time. */
const monsterActorId = (statBlock: string): string => stableId(`${MONSTERS_PACK_ID}/${statBlock}`)

/** A stat block's Actor, by Foundry's UUID. */
export const monsterUuid = (statBlock: string): string => `Compendium.${MONSTERS_PACK_ID}.Actor.${monsterActorId(statBlock)}`

const lower = (list: readonly string[]): string[] => list.map(each => each.toLowerCase())

/** A stat block's words, as a biography's HTML: its traits, then each kind of action under its heading. */
function wordsOf(monster: MonsterData): string {
  const part = (heading: string, list: readonly MonsterAction[]): string[] =>
    list.length ? [`<h3>${heading}</h3>`, ...list.map(each => `<p><strong>${escapeHtml(each.name)}.</strong> ${escapeHtml(each.text)}</p>`)] : []
  return [
    ...part('Traits', monster.traits), ...part('Actions', monster.actions), ...part('Bonus Actions', monster.bonusActions),
    ...part('Reactions', monster.reactions), ...part('Legendary Actions', monster.legendaryActions),
  ].join('')
}

function actorOf(monster: MonsterData): WorldDocument {
  const size = SIZE[monster.size] ?? SIZE.Medium!
  const { walk, climb, swim, fly, burrow, hover } = monster.speed
  const abilities = Object.fromEntries(Object.entries(monster.abilities).map(([key, ability]) => [key, { value: ability.score }]))
  const skills = Object.fromEntries(Object.keys(monster.skills).flatMap(name => (SKILL_KEYS[name] ? [[SKILL_KEYS[name], { value: 1 }]] : [])))
  return {
    _id: monsterActorId(monster.id), name: monster.name, type: 'npc', img: null,
    system: {
      abilities, skills,
      attributes: {
        ac: { calc: 'flat', flat: monster.ac }, hp: { value: monster.hp.average, max: monster.hp.average, formula: monster.hp.dice },
        movement: { walk, climb: climb ?? 0, swim: swim ?? 0, fly: fly ?? 0, burrow: burrow ?? 0, hover: hover ?? false, units: 'ft' },
      },
      details: {
        cr: monster.cr, alignment: monster.alignment, type: { value: monster.type.toLowerCase(), subtype: monster.tags ?? '' },
        biography: { value: wordsOf(monster) },
      },
      traits: {
        size: size.key, di: { value: lower(monster.immunities) }, dr: { value: lower(monster.resistances) },
        dv: { value: lower(monster.vulnerabilities) }, ci: { value: lower(monster.conditionImmunities) },
      },
    },
    prototypeToken: {
      name: monster.name, actorLink: false, width: size.squares, height: size.squares,
      disposition: monster.group === 'Animals' || monster.type === 'Humanoid' ? NEUTRAL : HOSTILE,
    },
    items: [], effects: [], folder: null, sort: 0, ownership: { default: 0 },
    flags: { playtable: { statBlock: monster.id } },
  }
}

export const MONSTERS_PACK: DocumentPack = { id: MONSTERS_PACK_ID, label: 'Monsters (SRD 5.2.1)', type: 'Actor', documents: MONSTERS.map(actorOf) }
