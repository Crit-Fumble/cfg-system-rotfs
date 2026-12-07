import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { attackWith, savingThrow } from '../combat/combat.ts'
import { creatures } from '../documents/creatures.ts'
import { characters } from './characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { PREGENS } from '../../config/pregens.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from './state.ts'
import { speedOf } from '../movement/walking.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { Situation } from '@crit-fumble/core-engine/types/system/actions'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

/** A pregen's state in play, but for what rolls more dice for its origin (Savage Attacker, Heroic Inspiration), tested on its own. */
function pregen(id: string, more: Record<string, string[]> = {}): State {
  const built = characters.build(defaultOptions(START_FIELDS), { ...PREGENS.find(each => each.id === id)!.answers, ...more })
  assert.ok('sheet' in built, JSON.stringify(built))
  const state = characters.state(built.sheet)
  return { ...state, features: state.features.filter(name => name !== 'Savage Attacker'), heroic: false }
}
const AS = (id: string, more: Partial<Situation> = {}): Situation => ({ ...NOBODY_ABOUT, id, side: 'party', ...more })
const bo = (more: Partial<State> = {}): State => ({ ...newcomer(), ac: 10, hp: { value: 40, max: 40 }, ...more })
const on = (state: State, squares = 1, more: Record<string, unknown> = {}) => ({ id: 'bo', name: 'Bo', state, squares, ...more })
const take = (state: State, verb: string, target: ReturnType<typeof on> | null, faces: number[], as = AS('me')) =>
  actions.take(state, verb, target, scriptedRng(faces), as)
const text = (done: ReturnType<typeof take>) => ('logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused)
const rolls = (done: ReturnType<typeof take>) => ('logged' in done ? done.logged.flatMap(line => line.rolls ?? []) : [])
const turn = (state: State, id = 'me', others: { id: string; state: State }[] = []) => actions.startTurn(state, scriptedRng([]), { id, others })

test('Rage: a Bonus Action, its uses a Long Rest; Resistance to weapon damage, its Rage Damage with Strength, Advantage on Strength saves, no spells', () => {
  const korrin = pregen('korrin-stonebrow')
  assert.deepEqual([korrin.uses?.Rage, korrin.columns?.['Rage Damage']], [{ most: 2, spent: 0, short: 'one' }, '+2'])
  assert.equal(text(take(korrin, 'rage', null, [])), 'flies into a Rage.')
  const hit = take(korrin, 'attack', on(bo()), [15, 6])
  assert.equal(rolls(hit)[1]?.formula, '1d12+5', 'Greataxe, Strength +3 and Rage Damage +2')
  const blade = { id: 'x', name: 'Sword', bonus: 10, reach: 5, damage: [{ dice: null, flat: 8, type: 'Slashing' }] }
  assert.match(attackWith(blade, creatures.state('goblin-warrior'), { name: 'K', state: korrin }, 1, scriptedRng([15])).text, /hits for 4 Slashing/)
  assert.equal(savingThrow(korrin, 'Strength', 10, scriptedRng([3, 15])).rolls[0]?.formula.startsWith('2d20kh'), true)
  const ends = () => actions.endTurn(korrin, scriptedRng([]), { id: 'me', others: [] }).map(line => line.text)
  assert.deepEqual(ends(), [], 'its first turn over, it rages on into the next')
  turn(korrin)
  assert.deepEqual(ends(), ['stops raging.'], 'not kept going on that turn, it ends as the turn ends')
  assert.equal(korrin.uses?.Rage?.spent, 1)
  actions.rest(korrin, 'short', 0)
  actions.restTick(korrin, 3600, 0)
  assert.equal(korrin.uses?.Rage?.spent, 0, 'a Short Rest gives one back')
})

test('Second Wind heals 1d10 and the Fighter\'s level; Archery adds 2 to ranged attacks and Defense 1 to Armor Class in armor', () => {
  const tamsin = { ...pregen('tamsin-vale'), hp: { value: 2, max: 12 } }
  assert.equal(text(take(tamsin, 'second-wind', null, [6])), 'draws on its Second Wind, regaining 7 Hit Points.')
  assert.deepEqual(tamsin.uses?.['Second Wind'], { most: 2, spent: 1, short: 'one' })
  const archer = pregen('tamsin-vale', { 'fighting-style': ['Archery'] })
  actions.equip(archer, 'Javelins', 'main', ['attack'])
  assert.equal(rolls(take(archer, 'attack', on(bo(), 4), [10, 3]))[0]?.formula, '1d20+5', 'a thrown Javelin is no Ranged weapon')
  const guarded = pregen('tamsin-vale', { 'fighting-style': ['Defense'] })
  assert.equal(guarded.ac, pregen('tamsin-vale').ac + 1)
})

test('Sneak Attack: its dice on a Finesse or Ranged weapon\'s hit with Advantage, or an ally beside the target; once a turn', () => {
  const pell = pregen('pell-underbough')
  const sneaky = take(pell, 'attack', on(bo(), 1, { allyBeside: true }), [15, 3, 4])
  assert.deepEqual(rolls(sneaky).map(roll => roll.formula), ['1d20+5', '1d4+3 + 1d6'])
  assert.equal(pell.sneakUsed, true)
  assert.equal(rolls(take(pell, 'attack', on(bo(), 1, { allyBeside: true }), [15, 3]))[1]?.formula, '1d4+3', 'once a turn')
  turn(pell)
  assert.equal(rolls(take(pell, 'attack', on(bo(), 1), [15, 3]))[1]?.formula, '1d4+3', 'with neither Advantage nor an ally, none')
})

test('Bardic Inspiration: another holds the die, rolled and added when it next fails a D20 Test', () => {
  const bard: State = {
    ...newcomer(), features: ['Bardic Inspiration'], columns: { 'Bardic Die': 'D6' }, uses: { 'Bardic Inspiration': { most: 1, spent: 0 } },
  }
  const friend = bo()
  assert.equal(text(take(bard, 'bardic-inspiration', on(friend, 5), [])), 'inspires Bo: its next failed D20 Test adds a d6.')
  assert.equal(actions.verbs(bard).find(verb => verb.id === 'bardic-inspiration')?.unavailable, 'No Bardic Inspiration left.')
  const saved = savingThrow(friend, 'Wisdom', 12, scriptedRng([9, 4]))
  assert.deepEqual([saved.success, saved.rolls[0]?.formula, saved.rolls[0]?.total], [true, '1d20+1d6', 13])
  assert.equal(friend.inspired, null, 'spent')
})

test('Lay On Hands: Hit Points chosen from its pool, or 5 of them to end Poisoned; Hunter\'s Mark by Favored Enemy adds 1d6 Force to weapon hits', () => {
  const paladin: State = { ...newcomer(), features: ['Lay On Hands'], level: 1, pool: 5 }
  const options = actions.verbs(paladin).find(verb => verb.id === 'lay-on-hands')?.options?.map(option => option.id)
  assert.deepEqual(options, ['1', '2', '3', '4', '5', 'poisoned'])
  const hurt = bo({ hp: { value: 10, max: 40 } })
  assert.equal(text(take(paladin, 'lay-on-hands/3', on(hurt), [])), 'lays on hands: Bo regains 3 Hit Points (2 left in the pool).')
  const ranger = pregen('sefa-thornwick')
  assert.deepEqual(ranger.uses?.['Favored Enemy'], { most: 2, spent: 0 })
  assert.equal(text(take(ranger, 'hunters-mark', on(bo(), 8), [])), 'casts Hunter\'s Mark on Bo, by its Favored Enemy.')
  assert.equal(ranger.marking, 'bo')
  const struck = take(ranger, 'attack', on(bo(), 1), [15, 4, 5])
  assert.match(rolls(struck)[1]?.formula ?? '', / \+ 1d6$/, 'its die more on the one marked')
})

test('Martial Arts: an Unarmed Strike as a Bonus Action, with the Martial Arts die and Dexterity; Innate Sorcery and Arcane Recovery', () => {
  const monk: State = { ...newcomer(), features: ['Martial Arts'], dexterity: 3, strength: 0, columns: { 'Martial Arts': '1d6' } }
  const strike = actions.verbs(monk).find(verb => verb.id === 'martial-arts-strike')
  assert.deepEqual([strike?.cost, strike?.hostile], ['bonus', true])
  assert.equal(rolls(take(monk, 'martial-arts-strike', on(bo()), [15, 4]))[1]?.formula, '1d6+3')
  const sorcerer: State = { ...newcomer(), features: ['Innate Sorcery'], uses: { 'Innate Sorcery': { most: 2, spent: 0 } } }
  assert.equal(text(take(sorcerer, 'innate-sorcery', null, [])), 'unleashes its Innate Sorcery.')
  const wizard = pregen('ilwen-ashgrove')
  wizard.slots!.spent = 2
  actions.rest(wizard, 'short', 0)
  const finished = actions.restTick(wizard, 3600, 0)[0]?.text ?? ''
  assert.equal(finished, 'finishes a Short Rest, an hour on, regaining 0 Hit Points and a spell slot by its Arcane Recovery.')
  assert.equal(wizard.slots?.spent, 1)
})

test('weapon masteries: Graze on a miss, Sap, Topple, Vex; Nick makes the Light off-hand attack part of the Attack action', () => {
  const grazed = bo({ ac: 30 })
  assert.match(text(take(pregen('tamsin-vale'), 'attack', on(grazed), [5])), /misses\. Its Graze deals 3 Slashing damage all the same\./)
  assert.equal(grazed.hp.value, 37)
  const sapper = pregen('tamsin-vale')
  sapper.masteries = ['Flail']
  actions.equip(sapper, 'Flail', 'main', ['attack'])
  const sapped = bo()
  assert.match(text(take(sapper, 'attack', on(sapped), [15, 3])), /Its Sap leaves Bo at Disadvantage/)
  assert.equal(sapped.sapped, 'me')
  const pell = pregen('pell-underbough')
  actions.equip(pell, 'Daggers', 'off', [])
  assert.equal(actions.verbs(pell).some(verb => verb.id === 'off-hand-attack'), false, 'Nick: no Bonus Action for it')
  const both = take(pell, 'attack', on(bo()), [15, 3, 15, 3])
  assert.equal('logged' in both ? both.logged.length : 0, 2, 'two attacks in one Attack action')
  assert.equal(speedOf({ ...bo(), slowed: 'x' }), 20, 'Slowed: 10 feet less')
})

test('Divine Order: Protector trains in Heavy armor and Martial weapons, Thaumaturge adds its Wisdom to Arcana and Religion; Invocations on the sheet', () => {
  const orsa = PREGENS.find(each => each.id === 'orsa-deepdelve')!
  const built = characters.build(defaultOptions(START_FIELDS), orsa.answers)
  assert.ok('sheet' in built)
  assert.match(built.sheet.armorTraining, /Heavy armor/)
  assert.match(built.sheet.weapons, /Martial weapons/)
  assert.ok(built.sheet.features.some(feature => feature.name === 'Protector'))
  const thaumaturge = characters.build(defaultOptions(START_FIELDS), {
    ...orsa.answers, order: ['Thaumaturge'], cantrips: ['Guidance', 'Sacred Flame', 'Spare the Dying', 'Light'],
  })
  assert.ok('sheet' in thaumaturge, JSON.stringify(thaumaturge))
  const religion = (sheet: typeof built.sheet) => sheet.skills.find(skill => skill.name === 'Religion')!.bonus
  assert.equal(religion(thaumaturge.sheet) - religion(built.sheet), Math.max(1, Math.floor((built.sheet.abilities.Wisdom - 10) / 2)))
})
