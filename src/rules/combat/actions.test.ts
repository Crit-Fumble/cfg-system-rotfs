import assert from 'node:assert/strict'
import { test } from 'node:test'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { SRD52_SETTING } from '../../config/settings.ts'
import { actions, COSTS } from './actions.ts'
import { roundsOf } from '../magic/spells/entries.ts'
import { OFF_HAND } from './attacks.ts'
import { ATTACK } from '../equipment/gear.ts'
import { PREGENS } from '../../config/pregens.ts'
import { ADRENALINE_RUSH } from '../character/species.ts'
import { creatures } from '../documents/creatures.ts'
import { walking } from '../movement/walking.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

/** A turn started with no one else about. */
const ALONE = { id: 'self', others: [] }

const noDice = scriptedRng([])
/** A caster with both movement spells this game plays prepared, and two level 1 slots. */
const caster = (): State => ({ ...newcomer(), spells: ['Expeditious Retreat', 'Longstrider'], slots: { level: 1, most: 2, spent: 0 } })
const ids = (state: State): string[] => actions.verbs(state).map(verb => `${verb.id}:${verb.cost}`)

test('5e counts its rounds in an Action, a Bonus Action, a Reaction, an object interaction, its movement and a rest, each with its own color', () => {
  assert.deepEqual(COSTS.map(cost => [cost.id, cost.label, cost.tone]), [
    ['action', 'Action', 'red'], ['bonus', 'Bonus Action', 'amber'], ['reaction', 'Reaction', 'violet'], ['object', 'Object Interaction', 'green'],
    ['move', 'Movement', 'blue'], ['rest', 'Rest', 'slate'],
  ])
  assert.deepEqual(['utilize', 'search', 'study', 'interact'].map(kind => actions.interactionCost(kind as 'utilize')), ['action', 'action', 'action', 'object'])
  const strong = { ...newcomer(), skills: { ...newcomer().skills, Athletics: 5 } }
  assert.deepEqual(actions.attempt(strong, { skill: 'Athletics', dc: 15 }, scriptedRng([10])), {
    success: true, rolls: [{ label: 'Athletics', formula: '1d20+5', faces: [10], total: 15, dc: 15, success: true }],
  })
  assert.deepEqual(actions.attempt(newcomer(), { skill: 'Strength', dc: 10 }, scriptedRng([9])), {
    success: false, rolls: [{ label: 'Strength', formula: '1d20', faces: [9], total: 9, dc: 10, success: false }],
  }, 'an ability check')
  assert.deepEqual(actions.attempt(newcomer(), null, scriptedRng([])), { success: true, rolls: [] }, 'none needed')
})

test('anyone may Dash as their Action; a Rogue\'s Cunning Action, from level 2, lets them Dash as a Bonus Action too', () => {
  const dashes = (state: State): string[] => ids(state).filter(id => id.startsWith('dash'))
  assert.deepEqual(dashes(newcomer()), ['dash:action'])
  const rogue: State = { ...newcomer(), features: ['Sneak Attack', 'Cunning Action'] }
  assert.deepEqual(dashes(rogue), ['dash:action', 'dash-bonus:bonus'])
  assert.equal(actions.verbs(rogue).find(verb => verb.id === 'dash-bonus')?.source, 'Cunning Action')
  assert.deepEqual(actions.take(rogue, 'dash-bonus', null, noDice), { logged: [] }, 'a Dash\'s effect is its pace')
})

test('Expeditious Retreat, by concentration for 10 minutes, lets its caster Dash as a Bonus Action while it lasts', () => {
  const state = caster()
  const retreat = actions.verbs(state).find(verb => verb.id === 'cast:expeditious-retreat')
  assert.deepEqual(retreat, {
    id: 'cast:expeditious-retreat', label: 'Cast Expeditious Retreat', short: 'Retreat', icon: 'book_open', cost: 'bonus', target: 'none', repeats: false,
    source: 'Spellcasting',
  })
  assert.deepEqual(actions.take(state, 'cast:expeditious-retreat', null, noDice), {
    logged: [{ text: 'casts Expeditious Retreat, a level 1 spell slot spent (1 left).' }],
  })
  assert.deepEqual(actions.effects(state), [{ name: 'Expeditious Retreat', roundsLeft: 100, concentration: true }])
  assert.equal(actions.verbs(state).find(verb => verb.id === 'dash-bonus')?.source, 'Expeditious Retreat')
  assert.deepEqual(walking.pace(state, ['dash', 'dash-bonus']), { walk: 1, hurried: 1 / 3 })
  assert.equal(walking.turnMovement(state, ['cast:expeditious-retreat'], 'walk'), 60, 'casting it takes the Dash action too')
  assert.match(actions.verbs(state).find(verb => verb.id === 'cast:longstrider')?.unavailable ?? '', /one a turn/, 'one spell slot a turn')
  for (let round = 0; round < 99; round++) assert.deepEqual(actions.startTurn(state, noDice, ALONE), [])
  assert.deepEqual(actions.startTurn(state, noDice, ALONE), [{ text: 'is no longer under Expeditious Retreat.' }])
  assert.equal(ids(state).includes('dash-bonus:bonus'), false, 'the Bonus Action Dash goes with it')
})

test('a caster concentrates on one spell at a time: casting a spell that needs it again ends the first', () => {
  const state = caster()
  actions.take(state, 'cast:expeditious-retreat', null, noDice)
  actions.startTurn(state, noDice, ALONE)
  const again = actions.take(state, 'cast:expeditious-retreat', null, noDice)
  assert.ok('logged' in again)
  assert.equal(again.logged[0]?.text, 'stops concentrating on Expeditious Retreat.')
  assert.deepEqual(actions.effects(state).map(effect => effect.name), ['Expeditious Retreat'])
})

test('Longstrider adds 10 feet to the Speed of the creature touched for an hour, or the caster\'s with none chosen', () => {
  const state = caster()
  const friend = newcomer()
  const longstrider = actions.verbs(state).find(verb => verb.id === 'cast:longstrider')
  assert.deepEqual([longstrider?.cost, longstrider?.target, longstrider?.reach], ['action', 'any', 1])
  assert.deepEqual(actions.take(state, 'cast:longstrider', { name: 'Bo', state: friend }, noDice), {
    logged: [{ text: 'casts Longstrider on Bo, a level 1 spell slot spent (1 left).' }],
  })
  assert.deepEqual(walking.describe(friend)[0], 'Speed 40 ft.')
  assert.deepEqual(actions.effects(friend), [{ name: 'Longstrider', roundsLeft: 600, concentration: false }])
  actions.startTurn(state, noDice, ALONE)
  actions.take(state, 'cast:longstrider', null, noDice)
  assert.deepEqual(walking.describe(state)[0], 'Speed 40 ft.')
  assert.deepEqual(actions.take(caster(), 'cast:longstrider', { name: 'a wolf', state: null }, noDice), { refused: 'Longstrider cannot change a wolf.' })
})

test('casting spends a spell slot; with none left a spell cannot be cast, and a long rest gives them back', () => {
  const state = caster()
  actions.take(state, 'cast:longstrider', null, noDice)
  actions.startTurn(state, noDice, ALONE)
  actions.take(state, 'cast:longstrider', null, noDice)
  assert.equal(actions.verbs(state).find(verb => verb.id === 'cast:longstrider')?.unavailable, 'No level 1 spell slots left.')
  assert.deepEqual(actions.take(state, 'cast:longstrider', null, noDice), { refused: 'No level 1 spell slots left.' })
  actions.rest(state, 'long', 0)
  assert.deepEqual(actions.restTick(state, 28800, 0), [{ text: 'finishes a Long Rest, 8 hours on.' }])
  assert.equal(state.slots?.spent, 0)
  assert.deepEqual(actions.effects(state), [], 'an hour\'s spell is over after a long rest')
})

test('each verb has an icon, a Board Game Icons name, and each icon means one thing, a condition\'s none but itself', () => {
  const features = ['Rage', 'Second Wind', 'Bardic Inspiration', 'Lay On Hands', 'Innate Sorcery', 'Favored Enemy', 'Martial Arts', 'Cunning Action']
  const everything: State = { ...caster(), features: [...features, 'Adrenaline Rush', 'Nimble Escape'] }
  const rest = { from: 0, at: 0, before: 0, needs: 3600, interruptions: 0, watching: false, watched: 0, exerted: 0, healed: 0, spent: 0 }
  const states: State[] = [
    everything, { ...everything, prone: true, grappled: { by: 'someone', dc: 12 } }, { ...everything, resting: { ...rest, kind: 'short' } },
    { ...everything, resting: { ...rest, kind: 'long' } }, { ...everything, resting: { ...rest, kind: 'long', watching: true } },
    { ...everything, paused: { before: 0, interruptions: 1, watched: 0 } },
  ]
  // A verb taken another way (a Bonus Action Dash, an Off-Hand Attack) is the same thing; so is every spell cast.
  const same: Record<string, string> = {
    'dash-bonus': 'dash', [ADRENALINE_RUSH]: 'dash', [OFF_HAND]: ATTACK, 'disengage-bonus': 'disengage', 'hide-bonus': 'hide',
  }
  const meanings = new Map<string, Set<string>>()
  const means = (icon: string, meaning: string): void => void meanings.set(icon, (meanings.get(icon) ?? new Set()).add(meaning))
  for (const verb of states.flatMap(state => actions.verbs(state))) {
    assert.ok(verb.icon, `${verb.label} has an icon`)
    means(verb.icon, verb.id.startsWith('cast:') ? 'a spell' : same[verb.id] ?? verb.id)
  }
  for (const status of actions.statuses) {
    means(status.icon, `the ${status.label} condition`)
  }
  for (const [icon, meaning] of meanings) assert.equal(meaning.size, 1, `${icon} stands for ${[...meaning].join(' and ')}`)
})

test('SRD durations in rounds of 6 seconds', () => {
  const durations = ['1 minute', '10 minutes', '1 hour', '8 hours', 'Up to 1 minute', 'Instantaneous', 'Until dispelled']
  assert.deepEqual(durations.map(roundsOf), [10, 100, 600, 4800, 10, 0, null])
})

test('a character\'s state from its sheet: its cantrips and prepared spells, every one this game plays, and its spell slots', () => {
  const ilwen = PREGENS.find(pregen => pregen.id === 'ilwen-ashgrove')!
  const answers = { ...ilwen.answers, spellbook: ['Detect Magic', 'Expeditious Retreat', 'Longstrider', 'Mage Armor', 'Magic Missile', 'Shield'],
    prepared: ['Expeditious Retreat', 'Longstrider', 'Mage Armor', 'Magic Missile'] }
  const built = characters.build(defaultOptions(START_FIELDS), answers)
  assert.ok('sheet' in built)
  const state = characters.state(built.sheet)
  assert.deepEqual([state.spells, state.slots], [
    ['Fire Bolt', 'Mage Hand', 'Light', 'Expeditious Retreat', 'Longstrider', 'Mage Armor', 'Magic Missile'], { level: 1, most: 2, spent: 0 },
  ])
})

test('Initiative scores instead of rolls: a monster\'s, or everyone\'s, 10 and the modifier, 5 less for one surprised', () => {
  const goblin = creatures.state('goblin-warrior')
  const hero = { ...newcomer(), initiative: 3 }
  const monsters = { [SRD52_SETTING.initiativeScores]: 'monsters' }
  assert.deepEqual(actions.rollInitiative(goblin, scriptedRng([]), false, monsters), { total: 12, logged: { text: 'takes its Initiative score: 12.' } })
  assert.equal(actions.rollInitiative(goblin, scriptedRng([]), true, monsters).total, 7, 'surprised: Disadvantage takes 5 off')
  assert.equal(actions.rollInitiative(hero, scriptedRng([15]), false, monsters).total, 18, 'a character still rolls')
  assert.equal(actions.rollInitiative(hero, scriptedRng([]), false, { [SRD52_SETTING.initiativeScores]: 'everyone' }).total, 13)
})
