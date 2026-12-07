/**
 * The SRD's classes, from "Classes": each class's core traits, its features table, and its
 * features with the level each comes at. A features table is printed in two halves, a column of the
 * page apiece: its left half (level, Proficiency Bonus, features, and the first of its other
 * columns where they fit) is read as it stands, and the rest as the rows of numbers after it. Its
 * other columns are named by EXTRA_COLUMNS below, which says what the SRD's table headings say for
 * each class.
 */
import { ABILITIES } from '../../src/config/abilities.ts'
import type { Ability, ClassData, ClassLevel, InvocationData, SkillData } from '../../src/types/sources.ts'
import { field, startingEquipment } from './parse-origins.ts'
import { idOf, paragraphs, plain, sectionAt, sectionsOf, tablesOf, type Line } from './text.ts'

const SLOTS = (top: number): string[] => Array.from({ length: top }, (_, index) => `Spell Slots ${index + 1}`)

/** Each class's features table's columns after its features, as its heading names them. */
const EXTRA_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  Barbarian: ['Rages', 'Rage Damage', 'Weapon Mastery'],
  Bard: ['Bardic Die', 'Cantrips', 'Prepared Spells', ...SLOTS(9)],
  Cleric: ['Channel Divinity', 'Cantrips', 'Prepared Spells', ...SLOTS(9)],
  Druid: ['Wild Shape', 'Cantrips', 'Prepared Spells', ...SLOTS(9)],
  Fighter: ['Second Wind', 'Weapon Mastery'],
  Monk: ['Martial Arts', 'Focus Points', 'Unarmored Movement'],
  Paladin: ['Channel Divinity', 'Prepared Spells', ...SLOTS(5)],
  Ranger: ['Favored Enemy', 'Prepared Spells', ...SLOTS(5)],
  Rogue: ['Sneak Attack'],
  Sorcerer: ['Sorcery Points', 'Cantrips', 'Prepared Spells', ...SLOTS(9)],
  Warlock: ['Eldritch Invocations', 'Cantrips', 'Prepared Spells', 'Spell Slots', 'Slot Level'],
  Wizard: ['Cantrips', 'Prepared Spells', ...SLOTS(9)],
}

const LEVELS = 20
const NUMBER = /^([+-]?[\d,]+|—|d\d+|\d+d\d+|\+\d+ ft\.|\d+(st|nd|rd|th))$/i
/** A line's cells, if every one is a number of a features table: a count, a bonus, dice, a distance or an ordinal. */
const numbersOf = (text: string): string[] | null => {
  const cells = text.trim().replace(/^\|\s*/, '').split(' | ').map(cell => plain(cell))
  return cells.every(cell => NUMBER.test(cell)) ? cells : null
}

function levelsOf(name: string, own: readonly Line[]): ClassLevel[] {
  const tables = tablesOf(own)
  const left = tables.flatMap(table => table.rows).filter(row => /^\d+$/.test(row[0] ?? '') && /^\+\d$/.test(row[1] ?? '')).slice(0, LEVELS)
  if (left.length !== LEVELS) throw new Error(`${name}'s features table has ${left.length} rows of levels, not ${LEVELS}`)
  const columns = EXTRA_COLUMNS[name] ?? []
  // How many of its other columns the left half holds: what its rows have past level, bonus and features.
  const inLeft = Math.max(0, ...left.map(row => row.length - 3))
  const rest = columns.slice(inLeft)
  // The rest: the first 20 lines running of numbers with a cell for each column left. A column of one is printed with no cells marked.
  const rows = own.map(line => numbersOf(line.text))
  let right: string[][] = []
  for (let start = 0; rest.length && start + LEVELS <= rows.length && right.length === 0; start++) {
    const run = rows.slice(start, start + LEVELS)
    if (run.every(row => row !== null && row.length === rest.length)) right = run as string[][]
  }
  if (rest.length && right.length !== LEVELS) throw new Error(`${name}'s features table has no run of ${LEVELS} rows of ${rest.length} numbers`)
  return left.map((row, index) => {
    const extras = [...row.slice(3, 3 + inLeft), ...(right[index] ?? [])]
    return {
      level: Number(row[0]),
      proficiencyBonus: Number(row[1]),
      features: plain(row[2] ?? '').split(/,\s*/).map(each => each.trim()).filter(each => each && each !== '—'),
      columns: Object.fromEntries(columns.map((column, at) => [column, plain(extras[at] ?? '')])),
    }
  })
}

/** The skills, from the Skills table in "Playing the Game". */
export function skills(lines: readonly Line[]): SkillData[] {
  const table = tablesOf(sectionAt(lines, 'Playing the Game', 26)).find(each => each.title === 'Skills')
  if (!table) throw new Error('there is no Skills table')
  const page = lines.find(line => line.text.trim() === '**Skills**')?.page ?? 0
  return table.rows.map(([name, ability, uses]) => ({ id: idOf(name!), name: plain(name!), ability: plain(ability!) as Ability, text: [uses!], page }))
}

export function classes(lines: readonly Line[]): ClassData[] {
  const chapter = sectionAt(lines, 'Classes', 26)
  const allSkills = skills(lines).map(skill => skill.name)
  return sectionsOf(chapter, 18).map(({ title: name, page, lines: own }) => {
    const offered = plain(field(own, 'Skill Proficiencies') ?? '')
    const chosen = /^Choose (\d+):\s*(.+)$/.exec(offered)
    const anyOf = /^Choose any (\d+) skills/.exec(offered)
    const features = sectionsOf(sectionAt(own, `${name} Class Features`, 14), 12).flatMap(({ title, lines: text }) => {
      const found = /^Level (\d+): (.+)$/.exec(title)
      return found ? [{ level: Number(found[1]), name: found[2]!, text: paragraphs(text) }] : []
    })
    return {
      id: idOf(name), name, page,
      text: [
        ...paragraphs(sectionAt(own, /^Becoming a /, 14)),
        ...features.flatMap(feature => [`**Level ${feature.level}: ${feature.name}**`, ...feature.text]),
      ],
      primaryAbility: plain(field(own, 'Primary Ability') ?? ''),
      hitDie: Number(/D(\d+)/.exec(field(own, 'Hit Point Die') ?? '')?.[1] ?? 0),
      savingThrows: ABILITIES.filter(ability => (field(own, 'Saving Throw') ?? '').includes(ability)),
      skills: chosen
        ? { choose: Number(chosen[1]), from: chosen[2]!.replace(/\bor\b/, ',').split(/,\s*/).map(each => each.trim()).filter(Boolean) }
        : anyOf ? { choose: Number(anyOf[1]), from: allSkills } : { choose: 0, from: [] },
      weapons: plain(field(own, 'Weapon Proficiencies') ?? ''),
      armor: plain(field(own, 'Armor Training') ?? ''),
      tools: field(own, 'Tool Proficiencies') === null ? null : plain(field(own, 'Tool Proficiencies')!),
      equipment: startingEquipment(field(own, 'Starting Equipment') ?? ''),
      levels: levelsOf(name, own),
      features,
    }
  })
}

/** The Warlock's Eldritch Invocations, from "Eldritch Invocation Options". */
export function invocations(lines: readonly Line[]): InvocationData[] {
  return sectionsOf(sectionAt(lines, 'Eldritch Invocation Options', 14), 12).map(({ title, page, lines: own }) => {
    const first = own[0]?.text.trim() ?? ''
    const prerequisite = /^_Prerequisite: (.+)_$/.exec(first)?.[1] ?? null
    const text = paragraphs(prerequisite ? own.slice(1) : own)
    return {
      id: idOf(title), name: title, page, text, prerequisite,
      level: Number(/Level (\d+)\+ Warlock/.exec(prerequisite ?? '')?.[1] ?? 1),
      repeatable: text.some(each => /^\*\*\*Repeatable\.?\*\*\*/.test(each)),
    }
  })
}
