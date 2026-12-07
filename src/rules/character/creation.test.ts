import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CreationAnswers } from '@crit-fumble/core-engine/types/creation'
import { srd52 } from '../../index.ts'
import type { Sheet } from '../../types/character.ts'
import { FIGHTER_ANSWERS } from './creation.fixture.ts'

const OPTIONS = { scores: ['standard-array', 'point-cost'], level: '1', equipment: 'choice' }
const POINT_COST = { method: 'point-cost', scores: { Strength: 15, Dexterity: 14, Constitution: 13, Intelligence: 8, Wisdom: 12, Charisma: 10 } }

/** A Human Soldier Fighter in chain mail. */
const FIGHTER: CreationAnswers = FIGHTER_ANSWERS

function sheetOf(answers: CreationAnswers): Sheet {
  const built = srd52.characters.build(OPTIONS, answers)
  assert.ok('sheet' in built, `not built: ${JSON.stringify('issues' in built ? built.issues : null)}`)
  return built.sheet
}

test('a Human Soldier Fighter by Point Cost: background increases, Hit Points, chain mail, Alert, skills, masteries and kit', () => {
  const sheet = sheetOf(FIGHTER)
  assert.deepEqual(sheet.abilities, { Strength: 17, Dexterity: 14, Constitution: 14, Intelligence: 8, Wisdom: 12, Charisma: 10 })
  assert.equal(sheet.hitPoints, 12, 'd10 plus the Constitution modifier of 2')
  assert.equal(sheet.armorClass, 16, 'Chain Mail, which a Fighter is trained in, adds no Dexterity')
  assert.equal(sheet.initiative, 4, 'Dexterity +2 and Alert\'s Proficiency Bonus')
  assert.equal(sheet.speed, 30)
  assert.deepEqual(sheet.skills.filter(skill => skill.proficient).map(skill => skill.name).sort(),
    ['Athletics', 'Insight', 'Intimidation', 'Perception', 'Survival'])
  assert.equal(sheet.passivePerception, 13, '10, Wisdom +1, proficiency +2')
  assert.deepEqual(sheet.feats, ['Savage Attacker', 'Alert', 'Defense'])
  assert.deepEqual(sheet.attacks.find(attack => attack.name === 'Greatsword'), {
    name: 'Greatsword', bonus: 5, damage: '2d6 + 3 Slashing', mastery: 'Graze', dice: '2d6', modifier: 3, type: 'Slashing', reach: 5,
  })
  assert.equal(sheet.gold, 4 + 14)
  assert.deepEqual(sheet.languages, ['Common', 'Dwarvish', 'Giant'])
  assert.ok(sheet.tools.includes('Dice'))
})

test('the form follows the answers: a class brings its skills and kits, a background its increases, a species its choices', () => {
  const { parts } = srd52.characters.form(OPTIONS, { class: ['Wizard'], species: ['Elf'] })
  assert.deepEqual(parts.map(part => [part.id, part.choose, part.chosen]), [
    ['class', 'class', 'Wizard'], ['background', 'background', null], ['species', 'species', 'Elf'], ['abilities', null, null], ['details', null, null],
  ], 'Foundry\'s 5e parts: a class, a background and a species each chosen, then ability scores and details')
  const asked = parts.flatMap(part => part.questions.map(question => question.id))
  assert.ok(
    ['class-skills', 'class-kit', 'cantrips', 'spellbook', 'prepared', 'lineage', 'lineage-ability', 'trait-Keen Senses'].every(id => asked.includes(id)),
    asked.join(', '),
  )
  assert.equal(asked.includes('masteries'), false, 'a Wizard masters no weapons')
  const cantrips = parts[0]!.questions.find(question => question.id === 'cantrips')
  assert.ok(cantrips?.kind === 'pick' && cantrips.min === 3 && cantrips.choices.some(choice => choice.id === 'Fire Bolt'))
})

test('a Wood Elf Wizard: three cantrips, a spellbook of six with four prepared, Speed 35 and the lineage\'s cantrip', () => {
  const sheet = sheetOf({
    ...FIGHTER, 'class': ['Wizard'], 'class-skills': ['Arcana', 'History'], 'class-kit': ['A'], 'cantrips': ['Fire Bolt', 'Light', 'Mage Hand'],
    'spellbook': ['Detect Magic', 'Feather Fall', 'Mage Armor', 'Magic Missile', 'Sleep', 'Thunderwave'],
    'prepared': ['Mage Armor', 'Magic Missile', 'Sleep', 'Thunderwave'],
    'background-feat-cantrips': ['Minor Illusion', 'Ray of Frost'], 'background-feat-spell': ['Find Familiar'], 'background-feat-ability': ['Intelligence'],
    'species': ['Elf'], 'lineage': ['Wood Elf'], 'lineage-ability': ['Wisdom'], 'trait-Keen Senses': ['Perception'],
    'background': ['Sage'], 'increase': ['two-one'], 'increase-two': ['Intelligence'], 'increase-one': ['Constitution'],
    'scores': { method: 'standard-array', scores: { Strength: 8, Dexterity: 14, Constitution: 13, Intelligence: 15, Wisdom: 12, Charisma: 10 } },
  })
  assert.equal(sheet.speed, 35)
  assert.deepEqual(sheet.spellcasting?.prepared.length, 4)
  assert.equal(sheet.spellcasting?.saveDc, 8 + 2 + 3, 'Intelligence 17')
  assert.ok(sheet.otherSpells.some(spell => spell.name === 'Druidcraft' && spell.ability === 'Wisdom'))
  assert.ok(sheet.otherSpells.some(spell => spell.from.startsWith('Magic Initiate')), 'the Sage\'s Magic Initiate (Wizard)')
})

test('a Rogue\'s Expertise is two of its own skills, and a Monk\'s Unarmored Defense adds Wisdom', () => {
  const rogue = sheetOf({
    ...FIGHTER, 'class': ['Rogue'], 'class-skills': ['Stealth', 'Acrobatics', 'Deception', 'Perception'], 'masteries': ['Dagger', 'Shortsword'],
    'expertise': ['Stealth', 'Perception'], 'class-language': ['Halfling'],
  })
  assert.equal(rogue.skills.find(skill => skill.name === 'Stealth')?.bonus, 2 + 4, 'Dexterity +2 and twice the Proficiency Bonus')
  assert.ok(rogue.languages.includes('Thieves’ Cant') && rogue.languages.includes('Halfling'))
  const monk = sheetOf({ ...FIGHTER, 'class': ['Monk'], 'class-skills': ['Acrobatics', 'Stealth'], 'class-tools': ['Flute'], 'class-kit': ['A'] })
  assert.equal(monk.armorClass, 10 + 2 + 1, 'Dexterity +2 and Wisdom +1')
})

test('broken answers are refused, each with its question: too few picks, the wrong array, too many points, a score past 20', () => {
  const issues = (answers: CreationAnswers): string[] => {
    const built = srd52.characters.build(OPTIONS, answers)
    return 'issues' in built ? built.issues.map(issue => issue.question) : []
  }
  assert.ok(issues({ ...FIGHTER, 'class-skills': ['Perception'] }).includes('class-skills'))
  assert.ok(issues({ ...FIGHTER, scores: { method: 'standard-array', scores: { ...POINT_COST.scores, Dexterity: 15 } } }).includes('scores'), 'two 15s')
  assert.ok(issues({ ...FIGHTER, scores: { method: 'point-cost', scores: { ...POINT_COST.scores, Intelligence: 15 } } }).includes('scores'))
  assert.deepEqual(issues({ ...FIGHTER, 'increase': ['one-each'] }), [], '+1 to each needs no more choices')
  const narrowed = srd52.characters.build({ ...OPTIONS, scores: ['standard-array'] }, FIGHTER)
  assert.ok('issues' in narrowed && narrowed.issues.some(issue => issue.question === 'scores'),
    'a Starting Scene that allows the Standard Array alone refuses Point Cost')
  const coins = srd52.characters.build({ ...OPTIONS, equipment: 'coins' }, { ...FIGHTER, 'class-kit': ['C'], 'background-kit': ['B'] })
  assert.ok('sheet' in coins && coins.sheet.gold === 155 + 50 && coins.sheet.equipment.length === 0, 'a coins-only scene leaves only the coins')
})

test('every pregen the system ships is a whole Level 1 character by the same answers a player gives, each of another class', () => {
  const classes = srd52.characters.pregens.map(pregen => {
    const built = srd52.characters.build(OPTIONS, pregen.answers)
    assert.ok('sheet' in built, `${pregen.name}: ${'issues' in built ? built.issues.map(issue => issue.text).join(' ') : ''}`)
    return built.sheet.className
  })
  assert.equal(new Set(classes).size, classes.length)
})
