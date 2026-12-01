import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { DATA_DIR, fileText, parseAll } from '../tools/srd/parse.ts'
import { applyFixes, type Fix } from '../tools/srd/text.ts'
import type {
  BackgroundData, ClassData, EquipmentData, FeatData, GlossaryData, MagicItemData, MonsterData,
  RulesSectionData, SkillData, SpeciesData, SpellData, SubclassData,
} from '../src/sources.ts'

const parsed = parseAll()
const committed = (kind: string): unknown => JSON.parse(readFileSync(resolve(DATA_DIR, `${kind}.json`), 'utf8'))

test('the SRD\'s data files are what the parsers write from its text, so none is edited by hand', () => {
  for (const [kind, data] of Object.entries(parsed)) {
    assert.equal(readFileSync(resolve(DATA_DIR, `${kind}.json`), 'utf8'), fileText(data), `${kind}.json: run node tools/srd/parse.ts`)
  }
})

test('a fix must match its text exactly once', () => {
  const fix: Fix = { why: 'test', find: 'a', replace: 'b' }
  assert.equal(applyFixes('xax', [fix]), 'xbx')
  assert.throws(() => applyFixes('xx', [fix]), /found 0 times/)
  assert.throws(() => applyFixes('aa', [fix]), /found 2 times/)
})

const skills = committed('skills') as SkillData[]
const species = committed('species') as SpeciesData[]
const backgrounds = committed('backgrounds') as BackgroundData[]
const feats = committed('feats') as FeatData[]
const classes = committed('classes') as ClassData[]
const spells = committed('spells') as SpellData[]
const equipment = committed('equipment') as EquipmentData

test('the SRD 5.2.1 has 18 skills, 9 species, 4 backgrounds, 12 classes, 17 feats and 339 spells', () => {
  assert.equal(skills.length, 18)
  assert.deepEqual((committed('languages') as { rarity: string }[]).map(each => each.rarity).join(''), `${'Standard'.repeat(10)}${'Rare'.repeat(9)}`)
  assert.equal((committed('alignments') as unknown[]).length, 9)
  assert.equal((committed('invocations') as unknown[]).length, 28)
  assert.deepEqual(species.map(each => each.name), ['Dragonborn', 'Dwarf', 'Elf', 'Gnome', 'Goliath', 'Halfling', 'Human', 'Orc', 'Tiefling'])
  assert.deepEqual(backgrounds.map(each => each.name), ['Acolyte', 'Criminal', 'Sage', 'Soldier'])
  assert.deepEqual(classes.map(each => each.name),
    ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'])
  assert.equal(feats.length, 17)
  assert.equal(spells.length, 339)
  assert.equal(equipment.weapons.length, 38)
  assert.equal(equipment.armor.length, 13)
})

test('every class has its 20 levels with the Proficiency Bonus rising from +2 to +6, a hit die, saves, skills to choose, ' +
  'and Level 1 features with text', () => {
  for (const each of classes) {
    assert.deepEqual(each.levels.map(level => level.level), Array.from({ length: 20 }, (_, index) => index + 1), each.name)
    assert.deepEqual([each.levels[0]!.proficiencyBonus, each.levels[19]!.proficiencyBonus], [2, 6], each.name)
    assert.ok([6, 8, 10, 12].includes(each.hitDie), `${each.name}'s hit die`)
    assert.equal(each.savingThrows.length, 2, `${each.name}'s saving throws`)
    assert.ok(each.skills.choose >= 2 && each.skills.from.every(skill => skills.some(known => known.name === skill)), `${each.name}'s skills`)
    const first = each.features.filter(feature => feature.level === 1)
    assert.deepEqual(first.map(feature => feature.name), each.levels[0]!.features, `${each.name}'s Level 1 features are the table's`)
    assert.ok(first.every(feature => feature.text.length > 0), `${each.name}'s Level 1 features have text`)
    assert.ok(each.equipment.length >= 2 && each.equipment.at(-1)!.items.length === 0, `${each.name} offers gear or coins`)
  }
})

test('a spellcasting class\'s Level 1 row gives its cantrips, prepared spells and slots, and every spell names classes that exist', () => {
  const wizard = classes.find(each => each.name === 'Wizard')!.levels[0]!.columns
  assert.deepEqual([wizard['Cantrips'], wizard['Prepared Spells'], wizard['Spell Slots 1']], ['3', '4', '2'])
  const warlock = classes.find(each => each.name === 'Warlock')!.levels[0]!.columns
  assert.deepEqual([warlock['Cantrips'], warlock['Spell Slots'], warlock['Slot Level']], ['2', '1', '1'])
  const names = new Set(classes.map(each => each.name))
  for (const spell of spells) assert.ok(spell.classes.every(name => names.has(name)), `${spell.name}: ${spell.classes.join(', ')}`)
  assert.ok(spells.every(spell => spell.text.length > 0 && spell.level >= 0 && spell.level <= 9), 'every spell has text and a level')
})

test('every background gives three abilities, two skills, an Origin feat that exists, a tool, and gear or 50 GP', () => {
  for (const each of backgrounds) {
    assert.equal(each.abilities.length, 3, each.name)
    assert.equal(each.skills.length, 2, each.name)
    assert.equal(feats.find(feat => feat.name === each.feat.name)?.category, 'Origin', each.name)
    assert.ok(each.tool.name, each.name)
    assert.deepEqual(each.equipment.at(-1), { label: 'B', items: [], gp: 50 }, each.name)
  }
})

test('every species is Humanoid with a size, a Speed and traits, and the tables its traits name', () => {
  for (const each of species) {
    assert.equal(each.creatureType, 'Humanoid', each.name)
    assert.ok(each.sizes.length >= 1 && each.speed >= 30 && each.traits.length >= 3, each.name)
  }
  assert.deepEqual(species.find(each => each.name === 'Elf')?.tables.map(table => table.title), ['Elven Lineages'])
  assert.equal(species.find(each => each.name === 'Dragonborn')?.tables[0]?.rows.length, 5)
})

test('the stat blocks: every one of Monsters A–Z and Animals, its numbers read, and its attacks with a bonus and damage', () => {
  const monsters = committed('monsters') as MonsterData[]
  const named = (name: string): MonsterData => monsters.find(each => each.name === name)!
  assert.deepEqual([monsters.length, monsters.filter(each => each.group === 'Animals').length], [330, 95])
  const goblin = named('Goblin Warrior')
  assert.deepEqual([goblin.ac, goblin.hp, goblin.initiative, goblin.crText, goblin.cr, goblin.xp], [15, { average: 10, dice: '3d6' }, 2, '1/4', 0.25, 50])
  assert.deepEqual(goblin.actions[0]?.attack, {
    kind: 'melee', bonus: 4, reach: 5, hit: [{ average: 5, dice: '1d6 + 2', type: 'Slashing' }],
    rider: 'plus 2 (1d4) Slashing damage if the attack roll had Advantage.',
  }, 'a damage on a condition is only told')
  assert.deepEqual(goblin.actions[1]?.attack?.range, { normal: 80, long: 320 })
  assert.deepEqual(named('Gold Dragon Wyrmling').speed, { walk: 30, fly: 60, swim: 30 })
  assert.deepEqual(named('Gold Dragon Wyrmling').multiattack, [{ name: 'Rend', count: 2 }])
  assert.deepEqual(named('Giant Rat').abilities.Intelligence, { score: 2, mod: -4, save: -4 }, 'an ability row whose bars fall between its cells')
  assert.deepEqual(named('Young White Dragon').abilities.Intelligence, { score: 6, mod: -2, save: -2 }, 'a minus sign the PDF lost, fixed')
  assert.deepEqual(named('Brown Bear').multiattack, [{ name: 'Bite', count: 1 }, { name: 'Claw', count: 1 }])
  assert.equal(named('Aboleth').xp, 5900, 'outside its lair')
  assert.deepEqual([named('Death Dog').immunities, named('Death Dog').conditionImmunities.length], [[], 6], 'immune to conditions alone, with no semicolon')
  for (const monster of monsters) {
    for (const action of monster.actions) {
      // The roper's tentacle grapples and deals no damage.
      if (!action.attack || monster.name === 'Roper') continue
      assert.ok(action.attack.hit.length > 0 && Number.isFinite(action.attack.bonus), `${monster.name}: ${action.name}`)
    }
  }
})

test('the rules: the Rules Glossary\'s 155 definitions with their tags, and every section of the chapters of rules', () => {
  const glossary = committed('glossary') as GlossaryData[]
  const tagged = (tag: string): string[] => glossary.filter(each => each.tag === tag).map(each => each.name)
  assert.equal(glossary.length, 155)
  assert.deepEqual(tagged('Condition'), [
    'Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible',
    'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious',
  ])
  assert.deepEqual([tagged('Action').length, tagged('Hazard').length, tagged('Area of Effect').length, tagged('Attitude').length], [12, 5, 6, 3])
  assert.ok(glossary.every(each => each.text.length > 0), 'every definition has text')
  const rules = committed('rules') as RulesSectionData[]
  assert.equal(rules.length, 208)
  assert.ok(rules.every(each => each.text.length > 0), 'every section has text')
  assert.ok(
    rules.some(each => each.name === 'Combat: The Order of Combat') && !rules.some(each => each.chapter === 'Spells' && each.name.startsWith('Acid Splash')),
    'a part is named for its section, and a catalog is not a section',
  )
  const section = (name: string): string[] => rules.find(each => each.name === name)!.text
  assert.ok(section('Combat: The Order of Combat').includes('***Playing on a Grid***'), 'a sidebar keeps its title, in title case')
  assert.ok(section('Combat: The Order of Combat').some(each => each.startsWith('***Ties.*** If a tie occurs')), 'a smaller heading runs in')
  assert.match(section('Combat: Making an Attack')[0]!, /fire a Ranged weapon, or make an attack roll as part of a spell/, 'a sidebar breaks no sentence')
  assert.ok(section('Rhythm of Play').some(each => each.startsWith('**3: The GM Narrates the Results of the Adventurers’ Actions.**')), 'a wrapped bold name')
  const table = (id: string, title: string) => rules.find(each => each.id === id)?.tables?.find(each => each.title === title)
  assert.deepEqual(table('hirelings', 'Hirelings'), {
    title: 'Hirelings', columns: ['Service', 'Cost'],
    rows: [['Skilled hireling', '2 GP per day'], ['Untrained hireling', '2 SP per day'], ['Messenger', '2 CP per mile']],
  }, 'a section keeps the tables printed in it')
  const services = table('spellcasting', 'Spellcasting Services')!
  assert.deepEqual(services.columns, ['Spell Level', 'Availability', 'Cost'])
  assert.deepEqual(services.rows.map(row => [row[0], row[2]]), [
    ['Cantrip', '30 GP'], ['1', '50 GP'], ['2', '200 GP'], ['3', '300 GP'], ['4–5', '2,000 GP'], ['6–8', '20,000 GP'], ['9', '100,000 GP'],
  ])
})

test('the subclasses, one a class with features from level 3, and the magic items with their categories and rarities', () => {
  const subclasses = committed('subclasses') as SubclassData[]
  assert.deepEqual(subclasses.map(each => each.class), classes.map(each => each.name))
  assert.ok(subclasses.every(each => each.features[0]?.level === 3 && each.features.every(feature => feature.text.length > 0)),
    'features from level 3, with text')
  const items = committed('magic-items') as MagicItemData[]
  assert.equal(items.length, 258)
  assert.deepEqual([...new Set(items.map(each => each.category))].sort(),
    ['Armor', 'Potion', 'Ring', 'Rod', 'Scroll', 'Staff', 'Wand', 'Weapon', 'Wondrous Item'])
  assert.ok(items.every(each => each.rarity.length > 0), 'every item has a rarity')
  const item = (name: string): MagicItemData => items.find(each => each.name === name)!
  assert.deepEqual(item('Shield, +1, +2, or +3').rarity, ['Uncommon', 'Rare', 'Very Rare'], '"Very Rare" is not also Rare')
  assert.deepEqual([item('Dragon Orb').rarity, item('Dragon Orb').attunement], [['Artifact'], true])
  const rogue = classes.find(each => each.name === 'Rogue')!
  assert.match(rogue.features.find(each => each.name === 'Sneak Attack')!.text[0]!, /attack roll if you have Advantage on the roll/,
    'the paragraph the table split, mended')
  assert.deepEqual(rogue.levels[19]!.features, ['Stroke of Luck'])
})
