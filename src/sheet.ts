/**
 * A Level 1 character's sheet in the 5e system, worked out from its choices (creation.ts) by the
 * SRD's rules: "Character Creation", Step 5, Fill In Numbers (Hit Points, Armor Class, Initiative,
 * attacks, passive Perception), the class's Level 1 features, the species' traits and the feats.
 * A sheet is worked out again from its choices each time it is read, so a correction to the rules
 * data reaches characters already made.
 */
import type { SheetView } from '@crit-fumble/core-engine/types/creation'
import { castingAbility, featNamed, levelOne, modifier, proficientWith, resolveItem, signed, spellsNamedIn, trainedIn } from './choices.ts'
import { INVOCATIONS, SKILLS } from './compendium.ts'
import type { Choices } from './creation.ts'
import { ABILITIES, type Ability, type Item } from './types/sources.ts'

export type Sheet = {
  level: 1
  className: string
  species: string
  lineage: string | null
  background: string
  size: string
  alignment: string
  abilities: Record<Ability, number>
  proficiencyBonus: number
  hitPoints: number
  hitDie: number
  armorClass: number
  /** What the Armor Class is from: the armor and shield worn, or the feature that sets it. */
  armorFrom: string
  speed: number
  initiative: number
  /** The damage types its species gives it Resistance to. */
  resistances?: string[]
  savingThrows: Ability[]
  skills: { name: string; ability: Ability; bonus: number; proficient: boolean; expertise: boolean }[]
  passivePerception: number
  weapons: string
  armorTraining: string
  tools: string[]
  languages: string[]
  weaponMasteries: string[]
  feats: string[]
  features: { name: string; from: string; text: string[] }[]
  spellcasting: {
    ability: Ability; saveDc: number; attack: number; cantrips: string[]; prepared: string[]; spellbook: string[]
    /** The spell slots, in words, and as how many there are of which level. */
    slots: string; slotLevel: number; slotCount: number
  } | null
  /** Spells from a species or a feat, each with where it comes from and the ability it is cast with. */
  otherSpells: { name: string; from: string; ability: Ability | null }[]
  /**
   * An attack with each weapon carried: its bonus, its damage in words, its weapon's mastery when the
   * character has it, and for play its damage dice, modifier and type, its reach in feet for a melee
   * weapon and its range in feet for one that is thrown or fires.
   */
  attacks: {
    name: string; bonus: number; damage: string; mastery: string | null
    dice: string; modifier: number; type: string; reach?: number; range?: { normal: number; long: number }
  }[]
  equipment: { name: string; count: number }[]
  gold: number
  backstory: string
}

const SHIELD_BONUS = 2
const UNARMORED_BASE = 10
const PASSIVE_BASE = 10
const DWARVEN_TOUGHNESS = 1
const MEDIUM_DEX_MOST = 2

/** A Level 1 caster's spell slots: a Warlock's Pact Magic slots of its Slot Level, anyone else's of level 1. */
function slotsOf(classData: Parameters<typeof levelOne>[0]): { slots: string; slotLevel: number; slotCount: number } {
  const pact = Boolean(classData.levels[0]!.columns['Slot Level'])
  const slotCount = levelOne(classData, pact ? 'Spell Slots' : 'Spell Slots 1')
  const slotLevel = pact ? levelOne(classData, 'Slot Level') : 1
  return { slots: `${slotCount} of level ${slotLevel}`, slotLevel, slotCount }
}

/** "1d8 + 3 Slashing", with the modifier left out at 0. */
const damageText = (dice: string, bonus: number, type: string): string => `${dice}${bonus ? ` ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)}` : ''} ${type}`

export function buildSheet(choices: Choices): Sheet {
  const { classData, species, background } = choices
  const abilities = Object.fromEntries(
    ABILITIES.map(ability => [ability, choices.scores[ability] + (choices.increases[ability] ?? 0)]),
  ) as Record<Ability, number>
  const mod = (ability: Ability): number => modifier(abilities[ability])
  const proficiencyBonus = classData.levels[0]!.proficiencyBonus
  const traitNames = species.traits.map(trait => trait.name)
  const featNames = [...choices.feats.map(feat => feat.name), ...(choices.fightingStyle ? [choices.fightingStyle] : [])]

  // Skills: the class's, the background's, the species', and Skilled's that are skills.
  const skillNames = new Set(SKILLS.map(skill => skill.name))
  const proficient = new Set([
    ...choices.classSkills, ...background.skills, ...choices.speciesSkills, ...choices.feats.flatMap(feat => feat.picks.filter(each => skillNames.has(each))),
  ])
  // Thaumaturge and Magician: their Wisdom modifier (at least +1) on two Intelligence skills.
  const ordered = ORDER_SKILLS[choices.order ?? ''] ?? []
  const skills = SKILLS.map(skill => {
    const has = proficient.has(skill.name)
    const expert = choices.expertise.includes(skill.name)
    const order = ordered.includes(skill.name) ? Math.max(1, mod('Wisdom')) : 0
    return {
      name: skill.name, ability: skill.ability, bonus: mod(skill.ability) + (has ? proficiencyBonus * (expert ? 2 : 1) : 0) + order, proficient: has,
      expertise: expert,
    }
  })
  const perception = skills.find(skill => skill.name === 'Perception')!

  // Equipment: both kits, and what is worn and wielded from them.
  const items: Item[] = [...choices.classKit.items, ...choices.backgroundKit.items]
  const resolved = items.map(item => ({ item, found: resolveItem(item) }))
  const armorWorn = resolved.flatMap(({ found }) =>
    (found && 'armor' in found && found.armor.category !== 'Shield' && trainedIn(classData, found.armor) ? [found.armor] : []))[0]
  const shield = resolved.some(({ found }) => found && 'armor' in found && found.armor.category === 'Shield' && trainedIn(classData, found.armor))
  const dex = mod('Dexterity')
  const ways: { ac: number; from: string }[] = []
  if (armorWorn) {
    const base = Number(/^\d+/.exec(armorWorn.armorClass)?.[0] ?? UNARMORED_BASE)
    const plus = armorWorn.category === 'Light' ? dex : armorWorn.category === 'Medium' ? Math.min(dex, MEDIUM_DEX_MOST) : 0
    ways.push({ ac: base + plus, from: armorWorn.name })
  } else {
    ways.push({ ac: UNARMORED_BASE + dex, from: 'no armor' })
    // Unarmored Defense: 10 plus Dexterity and another modifier, kept with a Shield only where the feature says so.
    const unarmored = classData.features.find(each => each.level === 1 && each.name === 'Unarmored Defense')?.text.join(' ') ?? ''
    const extra = /Dexterity and (\w+) modifiers/.exec(unarmored)?.[1] as Ability | undefined
    if (extra && (!shield || /use a Shield and still gain/.test(unarmored))) ways.push({ ac: UNARMORED_BASE + dex + mod(extra), from: 'Unarmored Defense' })
  }
  const best = ways.sort((a, b) => b.ac - a.ac)[0]!
  const armorClass = best.ac + (shield ? SHIELD_BONUS : 0)

  // Spellcasting at Level 1.
  const ability = castingAbility(classData)
  const spellcasting = ability
    ? {
        ability, saveDc: 8 + proficiencyBonus + mod(ability), attack: proficiencyBonus + mod(ability),
        cantrips: choices.cantrips, prepared: choices.prepared, spellbook: choices.spellbook,
        ...slotsOf(classData),
      }
    : null
  const otherSpells = [
    ...(choices.lineage
      ? spellsNamedIn(choices.lineage.text).map(spell => ({ name: spell.name, from: choices.lineage!.name, ability: choices.lineage!.ability }))
      : []),
    ...species.traits.filter(trait => !/Lineage|Legacy|Ancestry/.test(trait.name)).flatMap(trait =>
      spellsNamedIn(trait.text).map(spell => ({ name: spell.name, from: trait.name, ability: choices.lineage?.ability ?? null }))),
    ...choices.feats.flatMap(feat =>
      [...feat.cantrips, ...(feat.spell ? [feat.spell] : [])].map(name => ({ name, from: `${feat.name} (${feat.list})`, ability: feat.ability }))),
  ]

  // Attacks with the weapons carried, each once.
  const carried = resolved.flatMap(({ found }) => (found && 'weapon' in found ? [[found.weapon.name, found.weapon] as const] : []))
  const attacks = [...new Map(carried).values()].map(weapon => {
    const finesse = weapon.properties.some(each => each.startsWith('Finesse'))
    const useMod = weapon.kind === 'Ranged' ? dex : finesse ? Math.max(dex, mod('Strength')) : mod('Strength')
    const range = /Range (\d+)\/(\d+)/.exec(weapon.properties.join(' '))
    return {
      name: weapon.name,
      bonus: useMod + (proficientWith(classData, weapon) ? proficiencyBonus : 0),
      damage: damageText(weapon.damage, useMod, weapon.damageType),
      mastery: choices.masteries.includes(weapon.name) ? weapon.mastery : null,
      dice: weapon.damage, modifier: useMod, type: weapon.damageType,
      ...(weapon.kind === 'Melee' ? { reach: weapon.properties.includes('Reach') ? 10 : 5 } : {}),
      ...(range ? { range: { normal: Number(range[1]), long: Number(range[2]) } } : {}),
    }
  })

  const speedAfter = Number(/Speed increases to (\d+) feet/.exec(choices.lineage?.text.join(' ') ?? '')?.[1] ?? species.speed)
  const features = [
    ...classData.features.filter(each => each.level === 1).map(each => ({ name: each.name, from: classData.name, text: each.text })),
    ...species.traits.map(trait => ({ name: trait.name, from: species.name, text: trait.text })),
    ...featNames.map(name => ({ name, from: 'Feat', text: featNamed(name)?.text ?? [] })),
    ...(choices.order ? [{ name: choices.order, from: classData.name, text: orderText(classData, choices.order) }] : []),
    ...choices.invocations.map(name => ({ name, from: 'Eldritch Invocation', text: INVOCATIONS.find(each => each.name === name)?.text ?? [] })),
  ]
  return {
    level: 1, className: classData.name, species: species.name, lineage: choices.lineage?.name ?? null,
    background: background.name, size: choices.size, alignment: choices.alignment,
    abilities, proficiencyBonus,
    hitPoints: Math.max(1, classData.hitDie + mod('Constitution') + (traitNames.includes('Dwarven Toughness') ? DWARVEN_TOUGHNESS : 0)),
    hitDie: classData.hitDie,
    armorClass, armorFrom: `${best.from}${shield ? ', Shield' : ''}`,
    speed: speedAfter,
    initiative: dex + (featNames.includes('Alert') ? proficiencyBonus : 0),
    resistances: speciesResistances(species, choices.lineage),
    savingThrows: classData.savingThrows, skills,
    passivePerception: PASSIVE_BASE + perception.bonus,
    // Protector and Warden: Martial weapons, and Heavy or Medium armor.
    weapons: `${classData.weapons}${ORDER_TRAINING[choices.order ?? ''] ? ', Martial weapons' : ''}`,
    armorTraining: `${classData.armor}${ORDER_TRAINING[choices.order ?? ''] ? `, ${ORDER_TRAINING[choices.order ?? '']} armor` : ''}`,
    tools: [...new Set([
      ...choices.classTools, ...(choices.backgroundTool ? [choices.backgroundTool] : []),
      ...choices.feats.flatMap(feat => feat.picks.filter(each => !skillNames.has(each))),
    ])],
    languages: [...new Set(['Common', ...choices.languages, ...choices.classLanguages])],
    weaponMasteries: choices.masteries, feats: featNames, features, spellcasting, otherSpells, attacks,
    equipment: items.map(item => ({ name: `${item.name}${item.note ? ` (${item.note})` : ''}`, count: item.count })),
    gold: choices.classKit.gp + choices.backgroundKit.gp,
    backstory: choices.backstory,
  }
}

/** A trait's or a legacy's own Resistance: "You have Resistance to Poison damage." */
const RESISTANCE = /You have Resistance to (\w+) damage/
/** A Resistance whose type the Draconic Ancestry chosen gives ("Black: Acid"). */
const BY_ANCESTRY = /damage type determined by your Draconic Ancestry/

/** The damage types a species gives Resistance to, by its traits and the lineage or legacy chosen. */
function speciesResistances(species: { traits: { text: string[] }[] }, lineage: Choices['lineage']): string[] {
  const texts = [...species.traits.map(trait => trait.text.join(' ')), lineage?.text.join(' ') ?? '']
  const named = texts.flatMap(text => RESISTANCE.exec(text)?.[1] ?? [])
  const ancestry = texts.some(text => BY_ANCESTRY.test(text)) ? /: (\w+)$/.exec(lineage?.text[0] ?? '')?.[1] : undefined
  return [...new Set([...named, ...(ancestry ? [ancestry] : [])])]
}

/** The skills a Divine or Primal Order adds the Wisdom modifier to, and the armor a fighting one trains in, with Martial weapons. */
const ORDER_SKILLS: Readonly<Record<string, readonly string[]>> = { Thaumaturge: ['Arcana', 'Religion'], Magician: ['Arcana', 'Nature'] }
const ORDER_TRAINING: Readonly<Record<string, string>> = { Protector: 'Heavy', Warden: 'Medium' }

/** An Order's own paragraph of its feature's text: "Protector. Trained for battle, ...". */
const orderText = (classData: { features: { level: number; name: string; text: string[] }[] }, order: string): string[] =>
  classData.features.filter(each => each.level === 1 && /Order$/.test(each.name)).flatMap(each => each.text)
    .filter(paragraph => paragraph.includes(`***${order}.***`))

/** A sheet as the sections the browser draws, on the tabs dnd5e's character sheet has: Details, Features, Spells, Inventory and Biography. */
export function describe(sheet: Sheet, name: string): SheetView {
  const lineage = sheet.lineage ? ` (${sheet.lineage})` : ''
  return {
    title: name,
    subtitle: `Level 1 ${sheet.className}; ${sheet.species}${lineage}, ${sheet.background}; ${sheet.alignment}`,
    // No damage is kept yet, so a character is at its Hit Point maximum.
    bars: [
      { label: 'Hit Points', short: 'HP', kind: 'pool', value: sheet.hitPoints, max: sheet.hitPoints },
      { label: 'Armor Class', short: 'AC', kind: 'value', value: sheet.armorClass },
    ],
    sections: [
      {
        label: 'Abilities', tab: 'Details',
        rows: ABILITIES.map(ability => ({
          label: ability,
          value: `${sheet.abilities[ability]} (${signed(modifier(sheet.abilities[ability]))})` +
            `${sheet.savingThrows.includes(ability) ? ', save proficiency' : ''}`,
        })),
      },
      {
        label: 'Combat', tab: 'Details',
        rows: [
          { label: 'Hit Points', value: `${sheet.hitPoints} (Hit Die d${sheet.hitDie})` },
          { label: 'Armor Class', value: `${sheet.armorClass} (${sheet.armorFrom})` },
          { label: 'Initiative', value: signed(sheet.initiative) },
          { label: 'Speed', value: `${sheet.speed} ft.` },
          ...(sheet.resistances?.length ? [{ label: 'Resistances', value: sheet.resistances.join(', ') }] : []),
          { label: 'Size', value: sheet.size },
          { label: 'Proficiency Bonus', value: signed(sheet.proficiencyBonus) },
          { label: 'Passive Perception', value: String(sheet.passivePerception) },
        ],
      },
      {
        label: 'Attacks', tab: 'Details',
        rows: sheet.attacks.map(attack => ({
          label: attack.name, value: `${signed(attack.bonus)} to hit, ${attack.damage}${attack.mastery ? `; mastery: ${attack.mastery}` : ''}`,
        })),
      },
      {
        label: 'Skills', tab: 'Details',
        rows: sheet.skills.map(skill => ({
          label: `${skill.name}${skill.expertise ? ' (expertise)' : skill.proficient ? ' (proficient)' : ''}`, value: signed(skill.bonus),
        })),
      },
      ...(sheet.spellcasting
        ? [{
            label: 'Spellcasting', tab: 'Spells',
            rows: [
              { label: 'Ability', value: sheet.spellcasting.ability },
              { label: 'Save DC', value: String(sheet.spellcasting.saveDc) },
              { label: 'Spell attack', value: signed(sheet.spellcasting.attack) },
              { label: 'Spell slots', value: sheet.spellcasting.slots },
              ...(sheet.spellcasting.cantrips.length ? [{ label: 'Cantrips', value: sheet.spellcasting.cantrips.join(', ') }] : []),
              ...(sheet.spellcasting.spellbook.length ? [{ label: 'Spellbook', value: sheet.spellcasting.spellbook.join(', ') }] : []),
              ...(sheet.spellcasting.prepared.length ? [{ label: 'Prepared', value: sheet.spellcasting.prepared.join(', ') }] : []),
            ],
          }]
        : []),
      ...(sheet.otherSpells.length
        ? [{
          label: 'Other spells', tab: 'Spells',
          items: sheet.otherSpells.map(spell => `${spell.name}, from ${spell.from}${spell.ability ? ` (${spell.ability})` : ''}`),
        }]
        : []),
      {
        label: 'Proficiencies', tab: 'Features',
        rows: [
          { label: 'Weapons', value: sheet.weapons },
          { label: 'Armor', value: sheet.armorTraining },
          { label: 'Tools', value: sheet.tools.join(', ') || 'None' },
          { label: 'Languages', value: sheet.languages.join(', ') },
          ...(sheet.weaponMasteries.length ? [{ label: 'Weapon Mastery', value: sheet.weaponMasteries.join(', ') }] : []),
        ],
      },
      { label: 'Features and traits', tab: 'Features', items: sheet.features.map(feature => `${feature.name} (${feature.from})`) },
      {
        label: 'Equipment', tab: 'Inventory', gear: true,
        items: [...sheet.equipment.map(item => `${item.count > 1 ? `${item.count} ` : ''}${item.name}`), `${sheet.gold} GP`],
      },
      ...(sheet.backstory ? [{ label: 'Backstory', tab: 'Biography', text: [sheet.backstory] }] : []),
    ],
  }
}
