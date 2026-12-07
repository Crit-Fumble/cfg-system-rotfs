import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../../combat/actions.ts'
import { savingThrow, takeDamage } from '../../combat/combat.ts'
import { creatures } from '../../documents/creatures.ts'
import { carriedOf, fit } from '../../equipment/gear.ts'
import type { State } from '../../../types/state.ts'
import { newcomer } from '../../character/state.ts'
import { speedOf } from '../../movement/walking.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { Situation } from '@crit-fumble/core-engine/types/system/actions'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const caster = (...spells: string[]): State => ({
  ...newcomer(), spells, slots: { level: 1, most: 4, spent: 0 }, casting: { attack: 5, dc: 13, mod: 3 }, features: [],
})
const bo = (more: Partial<State> = {}): State => ({ ...newcomer(), ac: 10, hp: { value: 40, max: 40 }, type: 'Humanoid', ...more })
const on = (state: State, more: Record<string, unknown> = {}) => ({ id: 'bo', name: 'Bo', state, squares: 1, side: 'hostile' as const, ...more })
const AS = (more: Partial<Situation> = {}): Situation => ({ ...NOBODY_ABOUT, id: 'me', side: 'party', ...more })
const take = (state: State, verb: string, target: ReturnType<typeof on> | null, faces: number[], as = AS()) =>
  actions.take(state, verb, target, scriptedRng(faces), as)
const text = (done: ReturnType<typeof take>) => ('logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused)
const turn = (state: State, id: string, others: { id: string; state: State }[] = []) => actions.startTurn(state, scriptedRng([]), { id, others })
const turnEnds = (state: State, id: string, others: { id: string; state: State }[] = [], faces: number[] = []) =>
  actions.endTurn(state, scriptedRng(faces), { id, others }).map(line => line.text)

test('Sleep spares its caster\'s allies and those who do not sleep; at the end of its next turn one saves again, or sleeps; damage wakes it', () => {
  const foe = bo()
  const friend = bo()
  const elf = bo({ features: ['Trance'] })
  const near = [
    { id: 'a', name: 'Friend', state: friend, squares: 1, side: 'party' as const }, { id: 'e', name: 'Elf', state: elf, squares: 1, side: 'hostile' as const },
  ]
  const slept = take(caster('Sleep'), 'cast:sleep', on(foe), [2], AS({ inArea: near }))
  assert.match(text(slept), /Bo, who fails a Wisdom save/)
  assert.match(text(slept), /Elf, who makes a Wisdom save/, 'an Elf\'s Trance')
  assert.doesNotMatch(text(slept), /Friend/, 'an ally is spared')
  assert.deepEqual(turnEnds(foe, 'bo', [], [3]), ['fails a Wisdom save, and falls Unconscious under Sleep.'])
  assert.equal(actions.statusesOf(foe).includes('unconscious'), true)
  assert.deepEqual(takeDamage(foe, [{ amount: 1, type: 'Fire' }], scriptedRng([])).after, ['is roused from Sleep'])
  assert.equal(actions.statusesOf(foe).includes('unconscious'), false)
})

test('Hideous Laughter: a save again at the end of each of its turns, and as it takes damage, at Advantage', () => {
  const laughing = bo()
  take(caster('Hideous Laughter'), 'cast:hideous-laughter', on(laughing), [2])
  assert.deepEqual(turnEnds(laughing, 'bo', [], [4]), ['fails a Wisdom save against Hideous Laughter.'])
  const hurt = takeDamage(laughing, [{ amount: 2, type: 'Fire' }], scriptedRng([5, 15]))
  assert.deepEqual([hurt.after, hurt.rolls[0]?.formula], [['makes a Wisdom save, and is free of Hideous Laughter'], '2d20kh'])
})

test('Vicious Mockery: Disadvantage on the next attack it makes before its next turn ends; Shocking Grasp: no Opportunity Attacks till it starts', () => {
  const mocked = creatures.state('goblin-warrior')
  take(caster('Vicious Mockery'), 'cast:vicious-mockery', on(mocked), [3, 2])
  const swing = actions.take(mocked, 'attack', { id: 'me', name: 'Me', state: bo(), squares: 1 }, scriptedRng([10, 3, 2]), { ...NOBODY_ABOUT, id: 'bo' })
  assert.equal('logged' in swing && swing.logged[0]?.rolls?.[0]?.formula.startsWith('2d20kl'), true)
  assert.equal(mocked.effects.some(effect => effect.nextAttackDisadvantage), false, 'used up')
  const shocked = creatures.state('goblin-warrior')
  take(caster('Shocking Grasp'), 'cast:shocking-grasp', on(shocked), [15, 3])
  const leaving = { id: 'me', name: 'Me', state: bo(), squares: 1 }
  assert.equal(actions.reaction(shocked, 'leaves', leaving, []), null, 'no Opportunity Attack')
  assert.equal(actions.threatens(shocked), 1, 'its Reaction is not spent')
  turn(shocked, 'bo')
  assert.equal(actions.reaction(shocked, 'leaves', leaving, []), 'Opportunity Attack', 'its next turn, it may again')
})

test('Ray of Frost and Frost\'s Chill each take 10 feet off until the caster\'s next turn starts, and stack', () => {
  const frozen = bo()
  take(caster('Ray of Frost'), 'cast:ray-of-frost', on(frozen), [15, 4])
  take(caster('Ray of Frost'), 'cast:ray-of-frost', on(frozen), [15, 4], AS({ id: 'other' }))
  assert.equal(speedOf(frozen), 10)
  turn(caster(), 'me', [{ id: 'bo', state: frozen }])
  assert.equal(speedOf(frozen), 20)
})

test('Mage Armor wants one wearing no armor, and ends as armor goes on; Faerie Fire\'s Advantage only for one that sees; Heroism with no least', () => {
  const armored = { ...bo(), gear: carriedOf([{ name: 'Leather Armor', count: 1 }], '', 'Light armor'), worn: 'Leather Armor' }
  assert.match(text(take(caster('Mage Armor'), 'cast:mage-armor', on(armored), [])), /for one wearing no armor/)
  const robed = { ...bo(), gear: carriedOf([{ name: 'Leather Armor', count: 1 }], '', 'Light armor') }
  take(caster('Mage Armor'), 'cast:mage-armor', on(robed), [])
  actions.equip(robed, 'Leather Armor', 'worn', [])
  const donning = Array.from({ length: 10 }, () => turn(robed, 'bo').map(line => line.text).join(' ')).join(' ')
  assert.match(donning, /puts on Leather Armor\. Its Mage Armor ends\./)
  const lit = bo({ effects: [{ name: 'Faerie Fire', roundsLeft: 10, concentration: false, speedBonus: 0, grants: [], outlined: true }] })
  const at = (unseen: boolean) => actions.take(creatures.state('goblin-warrior'), 'attack', on(lit, { unseen }), scriptedRng([10, 3, 2]), AS({ id: 'g' }))
  const seen = at(false)
  assert.equal('logged' in seen && seen.logged[0]?.rolls?.[0]?.formula.startsWith('2d20kh'), true)
  const blind = at(true)
  assert.equal('logged' in blind && blind.logged[0]?.rolls?.[0]?.formula.startsWith('2d20kl'), true, 'unseen: Disadvantage, and no Faerie Fire')
  const plain = { ...caster('Heroism'), casting: { attack: 2, dc: 10, mod: 0 } }
  const hero = bo()
  take(plain, 'cast:heroism', on(hero, { side: 'party' }), [])
  turn(hero, 'bo')
  assert.equal(hero.tempHp ?? 0, 0, 'its spellcasting modifier, 0')
})

test('Hunter\'s Mark and Hex add their dice to a spell attack\'s hit; Hunter\'s Mark by Favored Enemy gives one hidden away', () => {
  const hexer = { ...caster('Fire Bolt'), hexing: 'bo' }
  const hit = take(hexer, 'cast:fire-bolt', on(bo()), [15, 4, 3])
  assert.match(text(hit), /hits for 7 Fire and Necrotic damage/)
  const ranger = { ...caster(), features: ['Favored Enemy'], uses: { 'Favored Enemy': { most: 2, spent: 0 } } }
  const marked = take(ranger, 'hunters-mark', on(bo()), [], AS({ hidden: true }))
  assert.deepEqual('outcomes' in marked ? marked.outcomes : [], [{ revealed: true }])
})

test('a spell of a minute is cast over 10 rounds, its Action each turn, its slot spent as it is done; Concentration broken, it fails', () => {
  const sage = caster('Identify')
  assert.match(text(take(sage, 'cast:identify', on(bo()), [])), /starts casting Identify on Bo, which takes 1 minute/)
  assert.equal(actions.verbs(sage).find(verb => verb.id === 'dash')?.unavailable, 'Casting Identify.')
  for (let round = 0; round < 9; round++) turn(sage, 'me')
  assert.equal(sage.slots?.spent, 0)
  assert.match(turn(sage, 'me').map(line => line.text).join(' '), /finishes casting Identify, a level 1 spell slot spent/)
  const broken = caster('Identify')
  take(broken, 'cast:identify', on(bo()), [])
  takeDamage(broken, [{ amount: 30, type: 'Fire' }], scriptedRng([2]))
  assert.equal(broken.effects.some(effect => effect.casting), false)
  assert.equal(broken.slots?.spent, 0, 'no slot spent')
})

test('in armor it lacks training with: Disadvantage on Strength and Dexterity saves and attacks, and no spells; an untrained Shield gives no AC', () => {
  const wizard = { ...caster('Fire Bolt'), gear: carriedOf([{ name: 'Chain Mail', count: 1 }, { name: 'Shield', count: 1 }], '', ''), strength: 3 }
  assert.equal(actions.gear(wizard).items.find(item => item.name === 'Chain Mail')?.places[0]?.unavailable, undefined, 'it may put it on')
  wizard.worn = 'Chain Mail'
  fit(wizard)
  assert.match(actions.verbs(wizard).find(verb => verb.id === 'cast:fire-bolt')?.unavailable ?? '', /cannot cast spells/)
  const saved = actions.take(wizard, 'search', null, scriptedRng([10]), AS())
  assert.equal('logged' in saved && saved.logged[0]?.rolls?.[0]?.formula.startsWith('1d20'), true, 'a Wisdom check is unhindered')
  assert.equal(savingThrow(wizard, 'Strength', 10, scriptedRng([12, 4])).rolls[0]?.formula, '2d20kl', 'a Strength save at Disadvantage')
  const ac = wizard.ac
  actions.equip(wizard, 'Shield', 'off', [])
  assert.equal(wizard.ac, ac, 'its Shield gives nothing')
})

test('Lay On Hands ends Poisoned from a spell too; Sneak Attack may be dealt again on another\'s turn; Rage is kept only by an enemy', () => {
  const sick = bo({ effects: [{ name: 'Ray of Sickness', roundsLeft: null, concentration: false, speedBonus: 0, grants: [], conditions: ['poisoned'] }] })
  const paladin = { ...caster(), features: ['Lay On Hands'], pool: 5 }
  assert.match(text(take(paladin, 'lay-on-hands/poisoned', on(sick, { side: 'party' }), [])), /no longer Poisoned/)
  assert.equal(actions.statusesOf(sick).includes('poisoned'), false)
  const rogue = bo({ sneakUsed: true })
  turn(bo(), 'other', [{ id: 'rogue', state: rogue }])
  assert.equal(rogue.sneakUsed, false, 'once a turn, whoever\'s')
  const barbarian = bo({ rage: { rounds: 100, kept: false } })
  actions.take(barbarian, 'attack', on(bo(), { side: 'party' }), scriptedRng([2]), AS())
  assert.equal(barbarian.rage?.kept, false, 'an attack on an ally keeps nothing going')
  actions.take(barbarian, 'attack', on(bo()), scriptedRng([2]), AS())
  assert.equal(barbarian.rage?.kept, true)
  barbarian.conditions = ['stunned']
  assert.deepEqual(actions.settle([{ id: 'b', state: barbarian }]), [{ id: 'b', line: { text: 'stops raging.' } }], 'Incapacitated, at once')
})
