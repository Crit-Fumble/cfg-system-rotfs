import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { Situation } from '@crit-fumble/core-engine/types/system/actions'
import { actions } from './actions.ts'
import { creatures } from '../documents/creatures.ts'
import { walking } from '../movement/walking.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

/** A turn started with no one else about. */
const ALONE = { id: 'self', others: [] }

const AS = (id: string, more: Partial<Situation> = {}): Situation => ({ ...NOBODY_ABOUT, id, side: 'party', ...more })
const goblin = (): State => creatures.state('goblin-warrior')
const bo = (more: Partial<State> = {}): State => ({ ...newcomer(), ac: 10, hp: { value: 20, max: 20 }, ...more })
const formula = (done: ReturnType<typeof actions.take>): string | undefined => ('logged' in done ? done.logged[0]?.rolls?.[0]?.formula : undefined)
const text = (done: ReturnType<typeof actions.take>): string | undefined => ('logged' in done ? done.logged[0]?.text : done.refused)
const outcomes = (done: ReturnType<typeof actions.take>) => ('outcomes' in done ? done.outcomes : undefined)
const on = (state: State, squares: number, more: Record<string, unknown> = {}) => ({ id: 'bo', name: 'Bo', state, squares, ...more })

test('a Dodging target is attacked at Disadvantage; a Disengaging one leaves a reach freely; a Help gives another Advantage, once', () => {
  const attacker = goblin()
  assert.equal(formula(actions.take(attacker, 'attack', on(bo(), 1, { selected: ['dodge'] }), scriptedRng([10, 5, 3]), AS('g'))), '2d20kl+4')
  const leaving = { id: 'bo', name: 'Bo', state: bo(), squares: 1, selected: ['disengage'] }
  assert.deepEqual(actions.react(attacker, 'leaves', leaving, scriptedRng([10, 3]), [], 'g'), [], 'no Opportunity Attack')
  const target = bo()
  const helped = text(actions.take(newcomer(), 'help', on(target, 1), scriptedRng([]), AS('ada')))
  assert.equal(helped, 'distracts Bo: the next attack on it by another has Advantage.')
  assert.equal(formula(actions.take(attacker, 'attack', on(target, 1), scriptedRng([3, 15, 3]), AS('g'))), '2d20kh+4')
  assert.equal(formula(actions.take(attacker, 'attack', on(target, 1), scriptedRng([10, 3]), AS('g'))), '1d20+4', 'used up')
  const unused = bo()
  actions.take(newcomer(), 'help', on(unused, 1), scriptedRng([]), AS('ada'))
  actions.startTurn(goblin(), scriptedRng([]), { id: 'g', others: [{ id: 'bo', state: unused }] })
  assert.ok(unused.distracted, 'another\'s turn leaves it')
  actions.startTurn(newcomer(), scriptedRng([]), { id: 'ada', others: [{ id: 'bo', state: unused }] })
  assert.equal(unused.distracted, null, 'it lasts until the helper\'s next turn starts')
})

test('Help on one down tries to stabilize it, DC 10 Medicine', () => {
  const down = bo({ hp: { value: 0, max: 20 } })
  assert.equal(text(actions.take(newcomer(), 'help', { name: 'Bo', state: down, squares: 1 }, scriptedRng([12]), AS('ada'))), 'stabilizes Bo.')
  assert.equal(down.stable, true)
  assert.deepEqual(down.deathSaves, { successes: 0, failures: 0 }, 'Stable, its death save counts start again')
})

test('Hide needs every foe out of sight and a DC 15 Stealth check, its total the number to find it; attacking gives it away; Search finds', () => {
  const sneak = goblin()
  assert.deepEqual(actions.take(sneak, 'hide', null, scriptedRng([]), AS('g', { seen: true })), { refused: 'A foe can see you: get out of its sight to hide.' })
  assert.deepEqual(outcomes(actions.take(sneak, 'hide', null, scriptedRng([12]), AS('g'))), [{ hidden: 18 }], 'Stealth +6')
  assert.deepEqual(outcomes(actions.take(sneak, 'hide', null, scriptedRng([5]), AS('g'))), undefined, '11 fails')
  const struck = actions.take(sneak, 'attack', on(bo(), 1), scriptedRng([2, 15, 3]), AS('g', { hidden: true }))
  assert.equal(formula(struck), '2d20kh+4', 'unseen, it attacks at Advantage')
  assert.deepEqual(outcomes(struck), [{ revealed: true }])
  const hiding = [{ id: 'g', name: 'the goblin', dc: 10 }, { id: 'h', name: 'the hag', dc: 18 }]
  const found = actions.take(newcomer(), 'search', null, scriptedRng([10]), AS('ada', { hiding }))
  assert.deepEqual([text(found), outcomes(found)], ['searches, and finds the goblin.', [{ found: ['g'] }]])
})

test('Search has Disadvantage against one in Dim Light alone: one check, its two d20s judged each way; Grapple and Shove give no one away', () => {
  const hiding = [{ id: 'g', name: 'the goblin', dc: 12 }, { id: 'h', name: 'the hag', dc: 12, dimly: true }]
  const mixed = actions.take(newcomer(), 'search', null, scriptedRng([14, 4]), AS('ada', { hiding }))
  assert.deepEqual([text(mixed), outcomes(mixed), formula(mixed)], ['searches (14, or 4 into Dim Light), and finds the goblin.', [{ found: ['g'] }], '2d20'])
  const dim = actions.take(newcomer(), 'search', null, scriptedRng([14, 4]), AS('ada', { hiding: [hiding[1]!] }))
  assert.deepEqual([text(dim), formula(dim)], ['searches, and finds nobody hidden.', '2d20kl'], 'all in Dim Light: one check at Disadvantage')
  const sneak = goblin()
  for (const verb of ['grapple', 'shove']) {
    assert.ok(!outcomes(actions.take(sneak, verb, on(bo(), 1), scriptedRng([2, 2]), AS('g', { hidden: true })))?.some(each => 'revealed' in each), verb)
  }
})

test('one hidden rolls Initiative at Advantage, as the Invisible do; with Initiative scores, 5 more', () => {
  const sneak = goblin()
  const rolled = actions.rollInitiative(sneak, scriptedRng([4, 15]), false, {}, true)
  assert.deepEqual([rolled.total, rolled.logged.text], [17, 'rolls Initiative at Advantage (hidden): 17.'])
  assert.equal(actions.rollInitiative(sneak, scriptedRng([]), false, { 'srd52.initiativeScores': 'everyone' }, true).total, 17, '10 + 2 + 5')
  const scores = { 'srd52.initiativeScores': 'everyone' }
  assert.equal(actions.rollInitiative(sneak, scriptedRng([]), true, scores, true).total, 12, 'hidden and surprised: they cancel')
})

test('Study rolls the skill that knows a creature\'s kind, what it recalls the GM\'s; Influence against 15 or its Intelligence, its outcome the GM\'s', () => {
  const studied = actions.take(newcomer(), 'study', { id: 'g', name: 'the goblin', state: goblin(), squares: 30 }, scriptedRng([16]), AS('ada'))
  assert.deepEqual([text(studied), 'logged' in studied && studied.logged[0]?.rolls?.[0]?.label, outcomes(studied)],
    ['studies the goblin.', 'Arcana', [{ forGm: 'the goblin is studied, Arcana 16: what is called to mind of it is yours to say.' }]])
  assert.equal(actions.verbs(newcomer()).find(verb => verb.id === 'study')?.reach, undefined, 'no reach of its own')
  const tamsin = { name: 'Tamsin', state: newcomer(), squares: 1 }
  assert.equal(text(actions.take(newcomer(), 'study', tamsin, scriptedRng([]), AS('ada'))), 'Nothing more is learned of Tamsin by studying.')
  const urged = goblin()
  const urge = (side: 'hostile' | 'neutral' | 'party', faces: number[], by: string, how = 'persuasion') =>
    actions.take(newcomer(), `influence/${how}`, { id: 'it', name: 'it', state: urged, squares: 2, side }, scriptedRng(faces), AS(by))
  const rolled = (done: ReturnType<typeof urge>) => ('logged' in done ? done.logged[0]?.rolls?.[0] : null)
  assert.deepEqual(actions.verbs(newcomer()).find(verb => verb.id === 'influence')?.options?.map(option => option.label),
    ['Deception', 'Intimidation', 'Performance', 'Persuasion', 'Animal Handling'], 'the player picks the way it urges')
  assert.equal(rolled(urge('hostile', [15, 3], 'cy'))?.formula, '2d20kl', 'Hostile: Disadvantage, not a refusal')
  assert.equal(rolled(urge('party', [3, 15], 'di'))?.formula, '2d20kh', 'Friendly: Advantage')
  assert.equal(rolled(urge('neutral', [10], 'ed', 'intimidation'))?.label, 'Intimidation', 'the skill picked is the one rolled')
  assert.deepEqual(outcomes(urge('neutral', [15], 'ada')), [{ influenced: { id: 'it', name: 'it', way: 'Persuasion', success: true, total: 15 } }],
    'what comes of it, its events decide, or a Game Master')
  assert.equal(text(urge('neutral', [2], 'bo')), 'urges it with persuasion, and it will not have it.')
  assert.equal(text(urge('neutral', [20], 'bo')), 'it will not hear that from you again yet: try another way.')
  assert.equal(text(urge('neutral', [20], 'bo', 'deception')), 'urges it with deception, and it works.', 'another way may still work')
  const it = { name: 'it', state: urged, squares: 2, side: 'neutral' as const }
  const later = actions.take(newcomer(), 'influence/persuasion', it, scriptedRng([20]), AS('bo', { time: 24 * 3600 }))
  assert.equal(text(later), 'urges it with persuasion, and it works.', 'a day of game time on, it hears that way again')
  assert.match(
    text(actions.take(newcomer(), 'influence', { name: 'it', state: urged, squares: 2 }, scriptedRng([]), AS('fi'))) ?? '',
    /nothing this character can do/,
    'never without a way chosen',
  )
})

test('a grapple holds its target at Speed 0, its attacks on others at Disadvantage, until it escapes or the grappler is gone from beside it', () => {
  const grappler = { ...newcomer(), strength: 3 }
  const held = goblin()
  assert.equal(text(actions.take(grappler, 'grapple', { ...on(held, 1), name: 'the goblin' }, scriptedRng([5]), AS('ada'))), 'grapples the goblin.')
  assert.deepEqual(held.grappled, { by: 'ada', dc: 13 })
  assert.equal(walking.pace(held, []).walk, null)
  assert.equal(formula(actions.take(held, 'attack', on(bo(), 1), scriptedRng([10, 4, 3]), AS('g'))), '2d20kl+4')
  assert.ok(actions.verbs(held).some(verb => verb.id === 'escape'))
  assert.deepEqual(actions.apart(held, 'ada').map(line => line.text), ['is no longer Grappled.'])
  assert.equal(held.grappled, null)
})

test('knocked Prone it lies down, crawls, is hit at Advantage from beside it and at Disadvantage from afar, ' +
  'and stays down until it stands up for half its Speed', () => {
  const lying = goblin()
  const strong = { ...newcomer(), strength: 3 }
  assert.equal(text(actions.take(strong, 'knock-prone', { ...on(lying, 1), name: 'the goblin' }, scriptedRng([2]), AS('ada'))), 'knocks the goblin Prone.')
  assert.equal(actions.lying(lying), true)
  assert.equal(walking.pace(lying, []).walk, 2 * walking.pace(goblin(), []).walk!)
  const archer = goblin()
  assert.equal(formula(actions.take(archer, 'attack', on(lying, 1), scriptedRng([2, 15, 3]), AS('h'))), '2d20kh+4')
  archer.hands = { main: 'Shortbow', off: null, both: true }
  assert.equal(formula(actions.take(archer, 'attack', on(lying, 6), scriptedRng([15, 2, 3]), AS('h'))), '2d20kl+4')
  actions.startTurn(lying, scriptedRng([]), ALONE)
  actions.startTurn(lying, scriptedRng([]), ALONE)
  assert.equal(lying.prone, true, 'Prone does not wear off')
  const stand = actions.verbs(lying).find(verb => verb.id === 'prone')
  assert.deepEqual([stand?.label, stand?.cost, stand?.rises], ['Stand Up', 'move', true], 'one key: Stand Up while Prone')
  const turn = AS('g', { moved: 20 })
  assert.match(text(actions.take(lying, 'prone', null, scriptedRng([]), turn)) ?? '', /Not enough movement left to stand/,
    '20 of 30 feet moved: 10 left, 15 wanted')
  assert.equal(text(actions.take(lying, 'prone', null, scriptedRng([]), AS('g', { moved: 15 }))), 'stands up.')
  assert.deepEqual([lying.prone, walking.turnMovement(lying, [], 'walk')], [false, 30 - 15], 'half its Speed, rounded down, off its turn\'s movement')
  assert.equal(actions.verbs(lying).find(verb => verb.id === 'prone')?.label, 'Drop Prone')
  assert.equal(text(actions.take(lying, 'prone', null, scriptedRng([]), AS('g'))), 'drops Prone.')
  assert.equal(lying.prone, true)
  actions.startTurn(lying, scriptedRng([]), ALONE)
  assert.equal(walking.turnMovement(lying, [], 'walk'), 30, 'a new turn, its whole Speed')
  lying.grappled = { by: 'x', dc: 10 }
  assert.match(actions.verbs(lying).find(verb => verb.id === 'prone')?.unavailable ?? '', /Speed of 0/, 'with no Speed it cannot right itself')
  assert.deepEqual(outcomes(actions.take(strong, 'shove', on(goblin(), 1), scriptedRng([2]), AS('ada'))), [{ pushed: 1 }])
})

test('Ready: the first foe to come within reach draws an attack, its Reaction', () => {
  const ready = goblin()
  const coming = on(bo(), 1)
  assert.deepEqual(actions.react(ready, 'enters', coming, scriptedRng([10, 3]), [], 'g'), [], 'with nothing readied, nothing')
  const readied = actions.react(ready, 'enters', coming, scriptedRng([10, 3]), ['ready'], 'g')[0]?.text
  assert.equal(readied, 'makes its readied attack on Bo with Scimitar and hits for 5 Slashing damage.')
  assert.equal(actions.threatens(ready), 0)
})

test('spells: Fire Bolt is a spell attack, Sacred Flame a Dexterity save, Cure Wounds heals one down back up', () => {
  const caster: State = {
    ...newcomer(), spells: ['Fire Bolt', 'Sacred Flame', 'Cure Wounds'], slots: { level: 1, most: 2, spent: 0 }, casting: { attack: 5, dc: 13, mod: 3 },
  }
  const fire = actions.verbs(caster).find(verb => verb.id === 'cast:fire-bolt')
  assert.deepEqual([fire?.target, fire?.reach, fire?.hostile, fire?.repeats], ['other', 24, true, true])
  const bolt = text(actions.take(caster, 'cast:fire-bolt', on(bo(), 4), scriptedRng([10, 7]), AS('ada')))
  assert.equal(bolt, 'attacks Bo with Fire Bolt and hits for 7 Fire damage.')
  assert.equal(text(actions.take(caster, 'cast:sacred-flame', on(bo(), 4), scriptedRng([5, 6]), AS('ada'))),
    'casts Sacred Flame on Bo, who fails a Dexterity save and takes 6 Radiant damage.')
  const down = bo({ hp: { value: 0, max: 20 }, deathSaves: { successes: 1, failures: 2 } })
  assert.equal(text(actions.take(caster, 'cast:cure-wounds', on(down, 1), scriptedRng([4, 5]), AS('ada'))),
    'casts Cure Wounds on Bo, who regains 12 Hit Points, a level 1 spell slot spent (1 left).')
  assert.deepEqual([down.hp.value, down.deathSaves, actions.status(down)], [12, { successes: 0, failures: 0 }, 'up'])
  assert.equal(caster.slots?.spent, 1, 'a cantrip spends no slot')
})

test('Help on an ally gives Advantage on its next ability check, once, until the helper\'s next turn starts', () => {
  const ally = bo()
  assert.equal(text(actions.take(newcomer(), 'help', on(ally, 1, { side: 'party' }), scriptedRng([]), AS('ada'))),
    'helps Bo: its next ability check has Advantage.')
  assert.equal(formula(actions.take(ally, 'search', null, scriptedRng([4, 15]), AS('bo'))), '2d20kh', 'its Search')
  assert.equal(formula(actions.take(ally, 'search', null, scriptedRng([4]), AS('bo'))), '1d20', 'used up')
  const later = bo()
  actions.take(newcomer(), 'help', on(later, 1, { side: 'party' }), scriptedRng([]), AS('ada'))
  actions.startTurn(newcomer(), scriptedRng([]), { id: 'ada', others: [{ id: 'bo', state: later }] })
  assert.equal(formula(actions.take(later, 'search', null, scriptedRng([4]), AS('bo'))), '1d20', 'gone as the helper\'s turn starts')
})

test('Hide at Disadvantage in armor whose Stealth says so; a spell with a Verbal component gives one hidden away', () => {
  const clanking = { ...newcomer(), gear: [{ name: 'Chain Mail', count: 1 }], worn: 'Chain Mail' }
  assert.equal(formula(actions.take(clanking, 'hide', null, scriptedRng([12, 3]), AS('ada'))), '2d20kl')
  assert.equal(formula(actions.take({ ...newcomer(), worn: 'Leather Armor' }, 'hide', null, scriptedRng([12]), AS('ada'))), '1d20')
  const caster = { ...newcomer(), spells: ['Longstrider'], slots: { level: 1, most: 2, spent: 0 } }
  assert.deepEqual(outcomes(actions.take(caster, 'cast:longstrider', null, scriptedRng([]), AS('ada', { hidden: true }))), [{ revealed: true }])
})

test('a ranged attack with a foe beside the attacker who sees it is at Disadvantage; grappling and shoving reach one size larger at most', () => {
  const archer = { ...goblin(), hands: { main: 'Shortbow', off: null, both: true } }
  assert.equal(formula(actions.take(archer, 'attack', on(bo(), 4), scriptedRng([15, 3, 3]), AS('g', { closeFoe: true }))), '2d20kl+4')
  assert.equal(formula(actions.take(goblin(), 'attack', on(bo(), 1), scriptedRng([15, 3]), AS('g', { closeFoe: true }))), '1d20+4', 'not a melee attack')
  const small = { ...newcomer(), size: 'Small' }
  assert.match(text(actions.take(small, 'grapple', on(bo({ size: 'Huge' }), 1), scriptedRng([]), AS('ada'))) ?? '', /too big/)
  assert.equal(text(actions.take(small, 'shove', on(bo({ size: 'Medium' }), 1), scriptedRng([20]), AS('ada'))), 'tries to shove away Bo, who slips free.')
})
