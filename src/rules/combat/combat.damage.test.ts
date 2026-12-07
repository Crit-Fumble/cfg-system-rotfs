import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.ts'
import { attackWith, deathSave, savingThrow, takeDamage } from './combat.ts'
import { creatures } from '../documents/creatures.ts'
import { environment } from '../movement/environment.ts'
import { attackIn, carriedOf } from '../equipment/gear.ts'
import { mastered } from './mastery.ts'
import type { Effect, State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const bo = (more: Partial<State> = {}): State => ({ ...newcomer(), ac: 10, hp: { value: 30, max: 30 }, ...more })
const effect = (more: Partial<Effect>): Effect => ({ name: 'Bless', roundsLeft: 10, concentration: false, speedBonus: 0, grants: [], ...more })
const concentrating = (): State => bo({ effects: [effect({ name: 'Bless', concentration: true })] })

test('damage is weighed one way from anything: each type\'s total by itself, the Resistance cantrip\'s die first, then Resistance', () => {
  const tough = bo({ resistances: ['Slashing'] })
  const took = takeDamage(tough, [{ amount: 3, type: 'Slashing' }, { amount: 3, type: 'Slashing' }, { amount: 4, type: 'Fire' }], scriptedRng([]))
  assert.equal(took.taken, 7, 'the two Slashing parts make 6, halved once to 3, and 4 Fire')
  const warded = bo({ resistances: ['Fire'], effects: [effect({ name: 'Resistance', reduce: '1d4' })] })
  assert.equal(takeDamage(warded, [{ amount: 9, type: 'Fire' }], scriptedRng([3])).taken, 3, '9 less 3 is 6, then halved: 3, not 9 halved less 3')
})

test('at 0 Hit Points, Temporary Hit Points still take damage first: all of it, and no death save is failed', () => {
  const down = bo({ hp: { value: 0, max: 30 }, tempHp: 5 })
  assert.deepEqual(takeDamage(down, [{ amount: 4, type: 'Fire' }], scriptedRng([])).after, [])
  assert.deepEqual([down.tempHp, down.deathSaves.failures], [1, 0])
  assert.deepEqual(takeDamage(down, [{ amount: 4, type: 'Fire' }], scriptedRng([])).after, ['fails a death save (1 of 3)'])
})

test('Concentration is saved for on damage from anything: a hazard, a Graze; and it ends as one is Incapacitated, with what it held on others', () => {
  const burned = concentrating()
  const hurt = environment.harm(burned, '4', 'Fire', scriptedRng([2]))
  assert.equal(hurt.text, 'takes 4 Fire damage. It loses concentration on Bless.')
  const grazed = concentrating()
  const sword = { id: 'x', name: 'Greatsword', bonus: 5, reach: 5, damage: [{ dice: '2d6', flat: 3, type: 'Slashing' }] }
  const weapon = { ...sword, weapon: { ability: 'Strength' as const, mod: 3, finesseOrRanged: false, mastery: 'Graze' } }
  const after = mastered(bo(), weapon, { name: 'Bo', state: grazed }, { hits: false, damage: 0 }, scriptedRng([15]), 'me')
  assert.equal(after?.text, 'Its Graze deals 3 Slashing damage all the same. Bo keeps concentrating on Bless.')
  const caster = concentrating()
  const blessed = bo({ effects: [effect({ name: 'Bless', heldBy: 'caster', d20: '1d4' })] })
  // Incapacitated by a spell's lasting effect (Sleep), not set by hand, which ends it there and then.
  caster.effects.push(effect({ name: 'Sleep', roundsLeft: 10, conditions: ['incapacitated'] }))
  const said = actions.settle([{ id: 'caster', state: caster }, { id: 'ally', state: blessed }])
  assert.deepEqual(said, [{ id: 'caster', line: { text: 'stops concentrating on Bless.' } }])
  assert.deepEqual(blessed.effects, [], 'what it held ends at once, not at its next turn')
})

test('death saves are saving throws: Bless\'s die and a Halfling\'s Luck count; Bless and Bane on one creature both count', () => {
  const dying = bo({ hp: { value: 0, max: 30 }, effects: [effect({ d20: '1d4' })] })
  assert.match(deathSave(dying, scriptedRng([8, 2]))?.text ?? '', /succeeds on a death save/, '8 and Bless\'s 2 make 10')
  const lucky = bo({ hp: { value: 0, max: 30 }, features: ['Luck'] })
  assert.match(deathSave(lucky, scriptedRng([1, 12]))?.text ?? '', /succeeds/, 'a 1 rolled again')
  const both = bo({ effects: [effect({ d20: '1d4' }), effect({ name: 'Bane', d20: '-1d4' })] })
  const save = savingThrow(both, 'Wisdom', 10, scriptedRng([10, 3, 1]))
  assert.deepEqual([save.rolls[0]?.formula, save.rolls[0]?.total], ['1d20+1d4-1d4', 12])
})

test('Heroic Inspiration rolls one d20 again, the lower of two, not the whole roll', () => {
  const hero = bo({ heroic: true })
  const target = { name: 'Gob', state: bo({ ac: 15 }) }
  const swing = { id: 'x', name: 'Club', bonus: 2, reach: 5, damage: [{ dice: '1d4', flat: 0, type: 'Bludgeoning' }] }
  const line = attackWith(swing, hero, target, 1, scriptedRng([4, 9, 17, 2]), { advantage: ['Help'], disadvantage: [] })
  assert.deepEqual([line.rolls?.[0]?.formula, line.rolls?.[0]?.total, line.rolls?.[0]?.success], ['2d20kh, the lower again+2', 19, true])
  const down = bo({ heroic: true })
  const saved = savingThrow(down, 'Wisdom', 15, scriptedRng([12, 3, 1]), { advantage: [], disadvantage: ['Poisoned'] })
  assert.deepEqual([saved.rolls[0]?.formula, saved.rolls[0]?.total], ['2d20kl, the lower again', 1], 'at Disadvantage, the higher still caps it')
})

test('Initiative, a Dexterity check, has Disadvantage while Poisoned; a Monk grapples by its Dexterity; Restrained, one cannot stand', () => {
  const sick = bo({ conditions: ['poisoned'] })
  assert.match(actions.rollInitiative(sick, scriptedRng([12, 5]), false, {}).logged.text, /at Disadvantage \(Poisoned\)/)
  const tied = bo({ prone: true, conditions: ['restrained'] })
  assert.equal(actions.verbs(tied).find(verb => verb.id === 'prone')?.unavailable, 'With a Speed of 0, it cannot stand.')
  const monk = { ...bo({ strength: 0, dexterity: 3, proficiencyBonus: 2, className: 'Monk', columns: { 'Martial Arts': '1d6' } }), features: ['Martial Arts'] }
  const gob = creatures.state('goblin-warrior')
  const grabbed = actions.take(monk, 'grapple', { id: 'g', name: 'Gob', state: gob, squares: 1 }, scriptedRng([10]), { ...NOBODY_ABOUT, id: 'm' })
  assert.equal('logged' in grabbed && grabbed.logged[0]?.rolls?.[0]?.dc, 13, '8 + Dexterity 3 + 2')
})

test('an Opportunity Attack with a Sap weapon saps until the attacker\'s next turn; a Long Rest ends Temporary Hit Points', () => {
  const sapper = creatures.state('goblin-warrior')
  sapper.masteries = ['Scimitar']
  const scimitar = sapper.gear.find(item => item.name === 'Scimitar')!.weapon!
  scimitar.mastery = 'Sap'
  scimitar.statBlock = { ...scimitar.statBlock!, weapon: { ability: 'Dexterity', mod: 2, finesseOrRanged: true, mastery: 'Sap' } }
  const runner = bo({ ac: 1 })
  actions.react(sapper, 'leaves', { id: 'r', name: 'Runner', state: runner, squares: 1 }, scriptedRng([10, 3]), [], 'gob')
  assert.equal(runner.sapped, 'gob')
  const rested = bo({ tempHp: 6 })
  actions.rest(rested, 'long', 0)
  actions.restTick(rested, 8 * 3600, 0)
  assert.equal(rested.tempHp, 0)
})

test('a Spear held in both hands strikes with its Versatile d8, and thrown with its own d6; Push drives one 10 feet; Stunned, one cannot act', () => {
  const spearman = bo({ strength: 2, gear: carriedOf([{ name: 'Spear', count: 2 }], 'Simple weapons', ''), hands: { main: 'Spear', off: null, both: true } })
  assert.equal(attackIn(spearman, 'main', 1)?.attack.damage[0]?.dice, '1d8')
  assert.equal(attackIn(spearman, 'main', 3)?.attack.damage[0]?.dice, '1d6', 'thrown')
  const pusher = bo()
  const maul = { id: 'x', name: 'Maul', bonus: 5, reach: 5, damage: [{ dice: '2d6', flat: 3, type: 'Bludgeoning' }] }
  const pushing = { ...maul, weapon: { ability: 'Strength' as const, mod: 3, finesseOrRanged: false, mastery: 'Push' } }
  assert.deepEqual(mastered(pusher, pushing, { name: 'Gob', state: bo() }, { hits: true, damage: 5 }, scriptedRng([]), 'me')?.outcomes, [{ pushed: 2 }])
  assert.deepEqual([actions.able(bo()), actions.able(bo({ conditions: ['stunned'] }))], [true, false])
})

test('Luck, Heroic Inspiration and Relentless Endurance are their player\'s choices: declined, they are not used', () => {
  const declined = <T>(run: () => T): T => actions.deciding(() => false, run)
  const lucky = bo({ features: ['Luck'] })
  const save = declined(() => savingThrow(lucky, 'Wisdom', 10, scriptedRng([1])))
  assert.deepEqual(save.rolls[0]?.faces, [1], 'its 1 kept')
  const hero = bo({ heroic: true })
  declined(() => savingThrow(hero, 'Wisdom', 15, scriptedRng([3])))
  assert.equal(hero.heroic, true, 'its Heroic Inspiration kept')
  const orc = bo({ features: ['Relentless Endurance'], uses: { 'Relentless Endurance': { most: 1, spent: 0 } }, hp: { value: 3, max: 30 } })
  assert.deepEqual(declined(() => takeDamage(orc, [{ amount: 5, type: 'Fire' }], scriptedRng([]))).after, ['falls Unconscious'])
  const asked: string[] = []
  const both = bo({ features: ['Luck'], heroic: true })
  actions.deciding((_state, choice) => (asked.push(choice), true), () => savingThrow(both, 'Wisdom', 15, scriptedRng([1, 3, 2])))
  assert.deepEqual(asked, ['luck', 'heroic'], 'each asked only as it may be used')
  const offered = actions.choicesOf(bo({ features: ['Luck'] })).map(choice => [choice.id, choice.always])
  assert.deepEqual(offered, [['luck', true], ['heroic', false], ['bardic', false]])
})
