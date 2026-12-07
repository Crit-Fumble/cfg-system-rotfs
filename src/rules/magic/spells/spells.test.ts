import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../../combat/actions.ts'
import { areaSquares } from '../../movement/areas.ts'
import { conditionsOf } from '../../combat/conditions.ts'
import { heal, savingThrow } from '../../combat/combat.ts'
import { SPELLS } from '../../../config/compendium.ts'
import { creatures } from '../../documents/creatures.ts'
import { SPELL_EFFECTS } from '../../../config/spell-effects.ts'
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
const on = (state: State, squares = 1, more: Record<string, unknown> = {}) => ({ id: 'bo', name: 'Bo', state, squares, ...more })
const AS = (more: Partial<Situation> = {}): Situation => ({ ...NOBODY_ABOUT, id: 'me', side: 'party', ...more })
const take = (state: State, verb: string, target: ReturnType<typeof on> | null, faces: number[], as = AS()) =>
  actions.take(state, verb, target, scriptedRng(faces), as)
const text = (done: ReturnType<typeof take>) => ('logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused)
const turn = (state: State, id: string, others: { id: string; state: State }[]) => actions.startTurn(state, scriptedRng([]), { id, others })

test('a spell on "a creature you can see" is refused on one unseen, in the dark, Invisible or hidden from the caster\'s side', () => {
  assert.match(text(take(caster('Charm Person'), 'cast:charm-person', on(bo(), 1, { unseen: true }), [])), /needs a creature you can see/)
  assert.match(text(take(caster('Magic Missile'), 'cast:magic-missile', on(bo(), 1, { hidden: true, side: 'hostile' }), [])), /you cannot see Bo/)
  const ally = on(bo(), 1, { hidden: true, side: 'party' })
  assert.doesNotMatch(text(take(caster('Healing Word'), 'cast:healing-word', ally, [3, 3])), /cannot see/, 'an ally hidden from foes')
  const dark = on(bo(), 1, { unseen: true })
  assert.doesNotMatch(text(take(caster('Cure Wounds'), 'cast:cure-wounds', dark, [3, 3])), /cannot see/, 'Cure Wounds needs a touch, not sight')
})

test('every cantrip and level-1 spell is played, but the three Reactions (and Hunter\'s Mark, by Favored Enemy)', () => {
  const missing = SPELLS.filter(spell => spell.level <= 1 && !SPELL_EFFECTS[spell.name]).map(spell => spell.name)
  assert.deepEqual(missing.sort(), ['Feather Fall', 'Hellish Rebuke', 'Hunter’s Mark', 'Shield'])
})

test('a spell attack of a chosen type; riders: Ray of Frost slows, Chill Touch stops healing until the end of the caster\'s next turn', () => {
  const orb = actions.verbs(caster('Chromatic Orb')).find(verb => verb.id === 'cast:chromatic-orb')
  assert.deepEqual(orb?.options?.map(option => option.label), ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison', 'Thunder'])
  assert.match(text(take(caster('Chromatic Orb'), 'cast:chromatic-orb/fire', on(bo()), [15, 1, 2, 3])), /hits for 6 Fire damage/)
  const frozen = bo()
  take(caster('Ray of Frost'), 'cast:ray-of-frost', on(frozen), [15, 4])
  assert.equal(speedOf(frozen), 20)
  const chilled = bo({ hp: { value: 10, max: 40 } })
  take(caster('Chill Touch'), 'cast:chill-touch', on(chilled), [15, 4])
  assert.equal(heal(chilled, 5), 0, 'it cannot regain Hit Points')
  const turnEnds = () => actions.endTurn(caster(), scriptedRng([]), { id: 'me', others: [{ id: 'bo', state: chilled }] })
  turnEnds()
  assert.equal(heal(chilled, 5), 0, 'the casting turn over, through the caster\'s next turn')
  turn(caster(), 'me', [{ id: 'bo', state: chilled }])
  assert.equal(heal(chilled, 5), 0, 'as its next turn starts, still')
  turnEnds()
  assert.equal(heal(chilled, 5), 5, 'and no longer once it ends')
})

test('saving throws: half on a success where the spell says; Charm Person only a Humanoid; Bane\'s die off its saves', () => {
  assert.match(text(take(caster('Inflict Wounds'), 'cast:inflict-wounds', on(bo()), [18, 6, 4])), /makes a Constitution save and takes 5 Necrotic damage/)
  assert.match(text(take(caster('Charm Person'), 'cast:charm-person', on(creatures.state('brown-bear')), [])), /cannot touch/)
  const charmed = bo()
  take(caster('Charm Person'), 'cast:charm-person', on(charmed), [2])
  assert.ok(conditionsOf(charmed).has('charmed'))
  const baned = bo()
  take(caster('Bane'), 'cast:bane', on(baned), [2])
  assert.equal(savingThrow(baned, 'Wisdom', 10, scriptedRng([12, 3])).rolls[0]?.formula, '1d20-1d4')
})

test('what lasts: Bless adds its die to attacks, Shield of Faith 2 to Armor Class, Mage Armor a base of 13; Heroism\'s Temporary Hit Points each turn', () => {
  const ally = bo()
  take(caster('Bless'), 'cast:bless', on(ally), [])
  const blessed = take(ally, 'attack', on(bo()), [10, 2])
  assert.match('logged' in blessed ? blessed.logged[0]?.rolls?.[0]?.formula ?? '' : '', /\+1d4$/, 'its die on the attack roll')
  const guarded = bo()
  take(caster('Shield of Faith'), 'cast:shield-of-faith', on(guarded), [])
  assert.equal(guarded.ac, 10 + 2)
  const armored = { ...newcomer(), dexterity: 2 }
  take(caster('Mage Armor'), 'cast:mage-armor', on(armored), [])
  assert.equal(armored.ac, 15)
  const brave = bo()
  take(caster('Heroism'), 'cast:heroism', on(brave), [])
  turn(brave, 'bo', [])
  assert.equal(brave.tempHp, 3, 'the caster\'s modifier')
})

test('Bless and Bane on up to three creatures: the target and its caster\'s other targets in range, one slot for all', () => {
  assert.equal(actions.verbs(caster('Bless')).find(verb => verb.id === 'cast:bless')?.targets, 3)
  const [ada, cy, dee] = [bo(), bo(), bo()]
  const blessing = caster('Bless')
  const others = [{ id: 'cy', name: 'Cy', state: cy, squares: 2 }, { id: 'dee', name: 'Dee', state: dee, squares: 3 }]
  const blessed = take(blessing, 'cast:bless', { ...on(ada), name: 'Ada' }, [], AS({ also: others }))
  assert.match(text(blessed), /^casts Bless on Ada, Cy and Dee, a level 1 spell slot spent/)
  assert.deepEqual([ada, cy, dee].map(each => each.effects.map(effect => effect.name)), [['Bless'], ['Bless'], ['Bless']])
  assert.equal(blessing.slots?.spent, 1, 'one slot for all three')
  const [wolf, rat] = [bo(), bo()]
  const baned = take(caster('Bane'), 'cast:bane', on(wolf), [2, 19], AS({ also: [{ id: 'rat', name: 'Rat', state: rat, squares: 1 }] }))
  assert.equal('logged' in baned ? baned.logged.length : 0, 2, 'a saving throw each')
  assert.deepEqual([wolf, rat].map(each => each.effects.length), [1, 0], 'the wolf failed its save, the rat made its own')
})

test('Magic Missile, False Life, Spare the Dying; Hex\'s curse and die; Divine Smite right after a weapon hit', () => {
  assert.match(text(take(caster('Magic Missile'), 'cast:magic-missile', on(bo()), [1, 2, 3])), /3 darts, 9 Force damage/)
  const life = caster('False Life')
  take(life, 'cast:false-life', null, [2, 3])
  assert.equal(life.tempHp, 9)
  const dying = bo({ hp: { value: 0, max: 40 } })
  assert.match(text(take(caster('Spare the Dying'), 'cast:spare-the-dying', on(dying), [])), /who is Stable/)
  const warlock = caster('Hex')
  const cursed = bo()
  take(warlock, 'cast:hex/wisdom', on(cursed), [])
  assert.equal(warlock.hexing, 'bo')
  const looked = actions.take(cursed, 'search', null, scriptedRng([10, 3]), AS({ id: 'bo' }))
  assert.equal('logged' in looked && looked.logged[0]?.rolls?.[0]?.formula, '2d20kl', 'a Wisdom check at Disadvantage')
  const paladin = { ...caster('Divine Smite'), strength: 3, proficiencyBonus: 2 }
  assert.match(actions.verbs(paladin).find(verb => verb.id === 'cast:divine-smite')?.unavailable ?? '', /right after hitting/)
  paladin.lastHit = { id: 'bo', melee: false, critical: false }
  assert.match(text(take(paladin, 'cast:divine-smite', on(bo()), [])), /after hitting with a Melee weapon or an Unarmed Strike/, 'not after a ranged hit')
  paladin.lastHit = { id: 'bo', melee: true, critical: false }
  assert.match(text(take(paladin, 'cast:divine-smite', on(bo()), [4, 5])), /9 Radiant damage more/)
  const critical = { ...caster('Divine Smite'), lastHit: { id: 'bo', melee: true, critical: true } }
  assert.match(text(take(critical, 'cast:divine-smite', on(bo()), [4, 5, 1, 2])), /12 Radiant damage more/, 'its dice twice on a Critical Hit')
})

test('an area: its damage rolled once, each in it saves; Thunderwave pushes those who fail 10 feet; one the engine cannot do goes to the GM', () => {
  const near = [{ id: 'a', name: 'A', state: bo(), squares: 1 }, { id: 'b', name: 'B', state: bo(), squares: 2 }]
  const burned = take(caster('Burning Hands'), 'cast:burning-hands', on(bo(), 1, { id: 'a', name: 'A' }), [2, 3, 3, 3, 18], AS({ inArea: near }))
  assert.match(text(burned), /A, who fails a Dexterity save and takes 8 Fire damage\. B, who makes a Dexterity save and takes 4 Fire damage\./)
  assert.equal('logged' in burned && burned.logged[0]?.rolls?.[0]?.label, 'Burning Hands damage', 'one roll, with the casting')
  const waved = take(caster('Thunderwave'), 'cast:thunderwave', on(bo(), 1, { id: 'a', name: 'A' }), [2, 3, 3, 18], AS({ inArea: near }))
  assert.deepEqual('outcomes' in waved ? waved.outcomes : [], [{ pushed: 2, id: 'a' }])
  const detected = take(caster('Detect Magic'), 'cast:detect-magic', null, [])
  assert.match('outcomes' in detected ? JSON.stringify(detected.outcomes) : '', /forGm.*Detect Magic: For the duration, you sense/)
})

test('the squares an area covers: a 15-foot cone toward the target, a cube from the caster, a sphere round the target', () => {
  assert.equal(areaSquares({ shape: 'cone', feet: 15, from: 'self' }, { x: 0, y: 0 }, { at: { x: 4, y: 0 }, size: 1 }).length, 7)
  assert.deepEqual(areaSquares({ shape: 'cube', feet: 15, from: 'self' }, { x: 0, y: 0 }, { at: { x: 4, y: 0 }, size: 1 }).map(at => `${at.x},${at.y}`).sort(),
    ['1,-1', '1,0', '1,1', '2,-1', '2,0', '2,1', '3,-1', '3,0', '3,1'])
  assert.equal(areaSquares({ shape: 'sphere', feet: 5, from: 'target' }, { x: 0, y: 0 }, { at: { x: 5, y: 5 }, size: 1 }).length, 9)
  assert.equal(areaSquares({ shape: 'cube', feet: 20, from: 'target' }, { x: 0, y: 0 }, { at: { x: 5, y: 5 }, size: 1 }).length, 16)
  // Ice Knife's Emanation round a Large target: within 5 feet of any square of its 2-by-2 space, 4 by 4 squares.
  const round = areaSquares({ shape: 'emanation', feet: 5, from: 'target' }, { x: 0, y: 0 }, { at: { x: 5, y: 5 }, size: 2 })
  assert.deepEqual([round.length, round.some(at => at.x === 4 && at.y === 4), round.some(at => at.x === 7 && at.y === 7)], [16, true, true])
})
