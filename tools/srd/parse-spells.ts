/**
 * The SRD's spells, from "Spell Descriptions": each spell's level, school and classes, its casting
 * time, range, components and duration, and its text.
 */
import type { SpellData } from '../../src/types/sources.ts'
import { idOf, joinLines, paragraphs, plain, sectionAt, sectionsOf, type Line } from './text.ts'

/** The value of "**Label:**" among a spell's opening lines, wrapped lines joined. Some spells say "Component" for "Components". */
function header(lines: readonly Line[], label: string): string {
  const labels = label === 'Components' ? ['Components', 'Component'] : [label]
  const start = lines.findIndex(line => labels.some(each => line.text.trim().startsWith(`**${each}:**`)))
  if (start < 0) throw new Error(`a spell has no ${label}: ${lines.slice(0, 6).map(line => line.text).join(' / ')}`)
  const taken = [lines[start]!.text.trim().replace(/^\*\*[^*]+:\*\*/, '')]
  // A value that wraps is set in under its label.
  for (const line of lines.slice(start + 1)) {
    if (!line.text.startsWith('  ') || /^\s*\*\*/.test(line.text)) break
    taken.push(line.text)
  }
  return plain(joinLines(taken))
}

const KIND_LINE = /^_.*_$/

export function spells(lines: readonly Line[]): SpellData[] {
  // A heading inside a spell, as over a creature's actions in a spell that summons one, is part of that spell.
  const sections: { title: string; page: number; lines: Line[] }[] = []
  for (const section of sectionsOf(sectionAt(lines, 'Spell Descriptions', 18), 12)) {
    const last = sections.at(-1)
    if (last && !KIND_LINE.test(section.lines[0]?.text.trim() ?? '')) last.lines.push({ page: section.page, text: `  **${section.title}**` }, ...section.lines)
    else sections.push(section)
  }
  return sections.map(({ title, page, lines: own }) => {
    // The line under the name, in italic: "Level 2 Evocation (Wizard)" or "Evocation Cantrip (Sorcerer, Wizard)", over one or two lines.
    const kindLines: string[] = []
    for (const line of own) {
      if (!KIND_LINE.test(line.text.trim())) break
      kindLines.push(line.text.trim())
    }
    const kind = plain(joinLines(kindLines))
    const leveled = /^Level (\d) (\w+) \((.+)\)$/.exec(kind)
    const cantrip = /^(\w+) Cantrip \((.+)\)$/.exec(kind)
    if (!leveled && !cantrip) throw new Error(`the spell ${title} is "${kind}", neither a level nor a cantrip`)
    const castingTime = header(own, 'Casting Time')
    const components = header(own, 'Components')
    const duration = header(own, 'Duration')
    const material = /M \((.+)\)$/.exec(components)?.[1] ?? null
    const durationAt = own.findIndex(line => line.text.trim().startsWith('**Duration:**'))
    let bodyStart = durationAt + 1
    while (own[bodyStart]?.text.startsWith('  ') && !/^\s*\*\*/.test(own[bodyStart]!.text)) bodyStart++
    return {
      id: idOf(title), name: title, page,
      text: paragraphs(own.slice(bodyStart)),
      level: leveled ? Number(leveled[1]) : 0,
      school: leveled ? leveled[2]! : cantrip![1]!,
      classes: (leveled ? leveled[3]! : cantrip![2]!).split(',').map(each => each.trim()),
      castingTime: castingTime.replace(/ or Ritual$/, ''),
      ritual: / or Ritual$/.test(castingTime),
      range: header(own, 'Range'),
      components: components.replace(/\s*\(.*\)$/s, '').split(',').map(each => each.trim()),
      material,
      duration: duration.replace(/^Concentration,? up to /, '').replace(/^\w/, first => first.toUpperCase()),
      concentration: /^Concentration/.test(duration),
    }
  })
}
