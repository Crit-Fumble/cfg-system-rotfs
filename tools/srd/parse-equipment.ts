/**
 * The SRD's equipment, from "Equipment": the weapons and armor tables (each printed in two halves,
 * a column of the page apiece, joined here row by row), the tools, and the adventuring gear.
 */
import type { ArmorData, EquipmentData, GearData, ToolData, WeaponData } from '../../src/types/sources.ts'
import { idOf, paragraphs, plain, sectionAt, sectionsOf, tablesOf, type Line, type Table } from './text.ts'

const isGroup = (row: readonly string[]): boolean => row.length === 1 && /^_[^_]+_$/.test(row[0]!)
const pageOf = (lines: readonly Line[], name: string): number => lines.find(line => line.text.includes(name))?.page ?? 0

/** A table's rows under each group, with the group's name. */
function grouped(table: Table): { group: string; row: string[] }[] {
  let group = ''
  return table.rows.flatMap(row => {
    if (isGroup(row)) {
      group = plain(row[0]!)
      return []
    }
    return [{ group, row }]
  })
}

/** The first table with exactly these columns. */
function tableWith(tables: readonly Table[], columns: readonly string[]): Table {
  const found = tables.find(table => table.columns.join('|') === columns.join('|'))
  if (!found) throw new Error(`no table has the columns ${columns.join(', ')}`)
  return found
}

function weapons(lines: readonly Line[], tables: readonly Table[]): WeaponData[] {
  const left = grouped(tableWith(tables, ['Name', 'Damage', 'Properties']))
  const right = tableWith(tables, ['Mastery', 'Weight', 'Cost']).rows
  if (left.length !== right.length) throw new Error(`the weapons table's halves have ${left.length} and ${right.length} rows`)
  return left.map(({ group, row: [name, damage, properties] }, index) => {
    const [mastery, weight, cost] = right[index]!
    const [category, kind] = group.split(' ') as ['Simple' | 'Martial', 'Melee' | 'Ranged']
    const dealt = /^(\S+) (\w+)$/.exec(damage!)
    return {
      id: idOf(name!), name: name!, category, kind,
      damage: dealt?.[1] ?? damage!, damageType: dealt?.[2] ?? '',
      properties: properties === '—' ? [] : properties!.split(/,\s*(?![^(]*\))/).map(each => each.trim()),
      mastery: mastery!, weight: weight!, cost: cost!, page: pageOf(lines, `${name} | ${damage}`),
    }
  })
}

function armor(lines: readonly Line[], tables: readonly Table[]): ArmorData[] {
  const left = grouped(tableWith(tables, ['Armor', 'Armor Class (AC)']))
  const right = tableWith(tables, ['Strength', 'Stealth', 'Weight', 'Cost']).rows
  if (left.length !== right.length) throw new Error(`the armor table's halves have ${left.length} and ${right.length} rows`)
  return left.map(({ group, row: [name, armorClass] }, index) => {
    const [strength, stealth, weight, cost] = right[index]!
    return {
      id: idOf(name!), name: name!, category: group.split(' ')[0] as ArmorData['category'], armorClass: armorClass!,
      strength: strength!, stealth: stealth!, weight: weight!, cost: cost!, page: pageOf(lines, `${name} | ${armorClass}`),
    }
  })
}

/** "Alchemist’s Supplies (50 GP)": a name and its cost. */
const priced = (title: string): { name: string; cost: string } => {
  const found = /^(.+?) \(([^)]+)\)$/.exec(title)
  return { name: found?.[1] ?? title, cost: found?.[2] ?? '' }
}

function tools(lines: readonly Line[]): ToolData[] {
  return ['Artisan’s Tools', 'Other Tools'].flatMap(group =>
    sectionsOf(sectionAt(lines, group, 14), 12).map(({ title, page, lines: own }) => {
      const { name, cost } = priced(title)
      const first = plain(own[0]?.text ?? '')
      return {
        id: idOf(name), name, cost, page,
        ability: /Ability: ([^|]+)/.exec(first)?.[1]?.trim() ?? '',
        weight: /Weight: (.+)$/.exec(first)?.[1]?.trim() ?? '',
        text: paragraphs(own),
      }
    }),
  )
}

function gear(lines: readonly Line[]): GearData[] {
  const section = sectionAt(lines, 'Adventuring Gear', 18)
  const rows = tablesOf(section).filter(table => table.columns.join('|') === 'Item|Weight|Cost').flatMap(table => table.rows.filter(row => !isGroup(row)))
  const described = new Map(sectionsOf(section, 12).map(({ title, lines: own }) => [plain(priced(title).name), paragraphs(own)]))
  return rows.map(([marked, weight, cost]) => {
    const name = plain(marked!)
    return {
      id: idOf(name), name, weight: weight!, cost: cost!, page: pageOf(section, `${marked} | `),
      text: described.get(name) ?? described.get(marked!) ?? [],
    }
  })
}

export function equipment(lines: readonly Line[]): EquipmentData {
  const tables = tablesOf(sectionAt(lines, 'Equipment', 26))
  return { weapons: weapons(lines, tables), armor: armor(lines, tables), tools: tools(lines), gear: gear(lines) }
}
