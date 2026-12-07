/**
 * What each cantrip and level-1 spell of the SRD does in play, as data (the spells' own text, from
 * data/spells.json, is what a player reads): its shape, and the few numbers the shape needs. spells.ts
 * carries each shape out. A spell whose effect the engine cannot carry out yet (an illusion, a
 * familiar, a sense) is still cast, logged and its text given to the Game Master to resolve (`gm`).
 *
 * Damage is the cantrips' at character level 1; their upgrades come with leveling. Areas of effect
 * are taken from the caster, or round the target, as each says (shared/utils/areas.ts).
 */
import type { ConditionId } from './conditions.ts'
import type { Ability } from './types/sources.ts'
import type { Effect } from './state.ts'

/** What a hit or a failed save does beyond its damage. */
export type Rider =
  | { noHealing: true }
  | { slowed: true }
  | { noOpportunityAttacks: true }
  | { visible: true }
  | { marked: true }
  | { outlined: true }
  | { mocked: true }
  | {
    conditions: readonly ConditionId[]; rounds: number | null; until?: number; held?: true
    /** Saved against again at the end of each of its turns, and what a failed second save gives (Sleep); what damage does. */
    repeat?: { then?: readonly ConditionId[] }; onDamage?: 'ends' | 'save'
    /** Those that do not sleep (an Elf's Trance, immune to Exhaustion) make its save. */
    sleeps?: true
  }
  | { d20: string; rounds: number; held: true }

/** The damage types a spell lets its caster choose among. */
const ORB = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison', 'Thunder']
const BURST = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison', 'Psychic', 'Thunder']

/** `targets`: how many creatures it is cast on at most ("up to three creatures"), its target and its caster's others in range. */
export type SpellEffect = { short: string; targets?: number } & (
  | { kind: 'attack'; melee?: true; dice: string; type: string; choose?: readonly string[]; rider?: Rider }
  /** `ignoresCover`: the target gains no benefit from Half Cover or Three-Quarters Cover (Sacred Flame). */
  | { kind: 'save'; ability: Ability; dice?: string; type?: string; half?: true; rider?: Rider; only?: readonly string[]; gm?: true; ignoresCover?: true }
  | {
    kind: 'area'; area: { shape: 'sphere' | 'cube' | 'cone' | 'emanation'; feet: number; from: 'self' | 'target' }
    ability: Ability; dice?: string; type?: string
    half?: true; rider?: Rider; push?: number; attack?: { dice: string; type: string }
    /** "Each creature of your choice": its caster's allies are spared. */
    choice?: true
  }
  | { kind: 'missiles'; dice: string; count: number; type: string }
  | { kind: 'heal'; dice: string }
  | { kind: 'stabilize' }
  | { kind: 'temp'; formula: string }
  | { kind: 'lasting'; on: 'self' | 'other'; effect: Partial<Effect> }
  | {
    kind: 'smite'; dice?: string; type?: string; more?: { dice: string; types: readonly string[] }; burn?: { dice: string; type: string }; ensnare?: true
    /** Cast only after a hit with a Melee weapon or an Unarmed Strike. */
    melee?: true
  }
  | { kind: 'weapon' }
  | { kind: 'hex' }
  | { kind: 'flame' }
  | { kind: 'gm' }
)

export const SPELL_EFFECTS: Readonly<Record<string, SpellEffect>> = {
  // Cantrips.
  'Acid Splash': { short: 'Acid', kind: 'area', area: { shape: 'sphere', feet: 5, from: 'target' }, ability: 'Dexterity', dice: '1d6', type: 'Acid' },
  'Chill Touch': { short: 'Chill', kind: 'attack', melee: true, dice: '1d10', type: 'Necrotic', rider: { noHealing: true } },
  'Dancing Lights': { short: 'Lights', kind: 'gm' },
  'Druidcraft': { short: 'Druidcraft', kind: 'gm' },
  'Eldritch Blast': { short: 'Blast', kind: 'attack', dice: '1d10', type: 'Force' },
  'Elementalism': { short: 'Elements', kind: 'gm' },
  'Fire Bolt': { short: 'Fire Bolt', kind: 'attack', dice: '1d10', type: 'Fire' },
  'Guidance': { short: 'Guide', kind: 'lasting', on: 'other', effect: { checkDie: '1d4' } },
  'Light': { short: 'Light', kind: 'gm' },
  'Mage Hand': { short: 'Hand', kind: 'gm' },
  'Mending': { short: 'Mend', kind: 'gm' },
  'Message': { short: 'Message', kind: 'gm' },
  'Minor Illusion': { short: 'Illusion', kind: 'gm' },
  'Poison Spray': { short: 'Spray', kind: 'attack', dice: '1d12', type: 'Poison' },
  'Prestidigitation': { short: 'Presto', kind: 'gm' },
  'Produce Flame': { short: 'Flame', kind: 'flame' },
  'Ray of Frost': { short: 'Frost', kind: 'attack', dice: '1d8', type: 'Cold', rider: { slowed: true } },
  'Resistance': { short: 'Resist', kind: 'lasting', on: 'other', effect: { reduce: '1d4' } },
  'Sacred Flame': { short: 'Flame', kind: 'save', ability: 'Dexterity', dice: '1d8', type: 'Radiant', ignoresCover: true },
  'Shillelagh': { short: 'Shillelagh', kind: 'lasting', on: 'self', effect: { shillelagh: true } },
  'Shocking Grasp': { short: 'Grasp', kind: 'attack', melee: true, dice: '1d8', type: 'Lightning', rider: { noOpportunityAttacks: true } },
  'Sorcerous Burst': { short: 'Burst', kind: 'attack', dice: '1d8', type: 'Acid', choose: BURST },
  'Spare the Dying': { short: 'Spare', kind: 'stabilize' },
  'Starry Wisp': { short: 'Wisp', kind: 'attack', dice: '1d8', type: 'Radiant', rider: { visible: true } },
  'Thaumaturgy': { short: 'Thaum', kind: 'gm' },
  'True Strike': { short: 'Strike', kind: 'weapon' },
  'Vicious Mockery': { short: 'Mock', kind: 'save', ability: 'Wisdom', dice: '1d6', type: 'Psychic', rider: { mocked: true } },
  // Level 1.
  'Alarm': { short: 'Alarm', kind: 'gm' },
  'Animal Friendship': { short: 'Befriend', kind: 'save', ability: 'Wisdom', only: ['Beast'], rider: { conditions: ['charmed'], rounds: 14400 } },
  'Bane': { short: 'Bane', kind: 'save', ability: 'Charisma', rider: { d20: '-1d4', rounds: 10, held: true }, targets: 3 },
  'Bless': { short: 'Bless', kind: 'lasting', on: 'other', effect: { d20: '1d4' }, targets: 3 },
  'Burning Hands': {
    short: 'Burn', kind: 'area', area: { shape: 'cone', feet: 15, from: 'self' }, ability: 'Dexterity', dice: '3d6', type: 'Fire', half: true,
  },
  'Charm Person': { short: 'Charm', kind: 'save', ability: 'Wisdom', only: ['Humanoid'], rider: { conditions: ['charmed'], rounds: 600 } },
  'Chromatic Orb': { short: 'Orb', kind: 'attack', dice: '3d8', type: 'Acid', choose: ORB },
  'Color Spray': {
    short: 'Spray', kind: 'area', area: { shape: 'cone', feet: 15, from: 'self' }, ability: 'Constitution',
    rider: { conditions: ['blinded'], rounds: null, until: 2 },
  },
  'Command': { short: 'Command', kind: 'save', ability: 'Wisdom', gm: true },
  'Comprehend Languages': { short: 'Tongues', kind: 'gm' },
  'Create or Destroy Water': { short: 'Water', kind: 'gm' },
  'Cure Wounds': { short: 'Cure', kind: 'heal', dice: '2d8' },
  'Detect Evil and Good': { short: 'Detect', kind: 'gm' },
  'Detect Magic': { short: 'Detect', kind: 'gm' },
  'Detect Poison and Disease': { short: 'Detect', kind: 'gm' },
  'Disguise Self': { short: 'Disguise', kind: 'gm' },
  'Dissonant Whispers': { short: 'Whispers', kind: 'save', ability: 'Wisdom', dice: '3d6', type: 'Psychic', half: true },
  'Divine Favor': { short: 'Favor', kind: 'lasting', on: 'self', effect: { weaponDamage: { dice: '1d4', type: 'Radiant' } } },
  'Divine Smite': { short: 'Smite', kind: 'smite', dice: '2d8', type: 'Radiant', more: { dice: '1d8', types: ['Fiend', 'Undead'] }, melee: true },
  'Ensnaring Strike': { short: 'Ensnare', kind: 'smite', ensnare: true },
  'Entangle': {
    short: 'Entangle', kind: 'area', area: { shape: 'cube', feet: 20, from: 'target' }, ability: 'Strength',
    rider: { conditions: ['restrained'], rounds: 10, held: true },
  },
  'Expeditious Retreat': { short: 'Retreat', kind: 'lasting', on: 'self', effect: { grants: ['dash-bonus'] } },
  'Faerie Fire': { short: 'Faerie', kind: 'area', area: { shape: 'cube', feet: 20, from: 'target' }, ability: 'Dexterity', rider: { outlined: true } },
  'False Life': { short: 'Life', kind: 'temp', formula: '2d4+4' },
  'Find Familiar': { short: 'Familiar', kind: 'gm' },
  'Floating Disk': { short: 'Disk', kind: 'gm' },
  'Fog Cloud': { short: 'Fog', kind: 'gm' },
  'Goodberry': { short: 'Berries', kind: 'gm' },
  'Grease': {
    short: 'Grease', kind: 'area', area: { shape: 'cube', feet: 10, from: 'target' }, ability: 'Dexterity', rider: { conditions: ['prone'], rounds: null },
  },
  'Guiding Bolt': { short: 'Bolt', kind: 'attack', dice: '4d6', type: 'Radiant', rider: { marked: true } },
  'Healing Word': { short: 'Heal', kind: 'heal', dice: '2d4' },
  'Heroism': { short: 'Heroism', kind: 'lasting', on: 'other', effect: { heroism: true, immune: ['frightened'] } },
  'Hex': { short: 'Hex', kind: 'hex' },
  'Hideous Laughter': {
    short: 'Laughter', kind: 'save', ability: 'Wisdom', rider: { conditions: ['prone', 'incapacitated'], rounds: 10, held: true, repeat: {}, onDamage: 'save' },
  },
  'Ice Knife': {
    short: 'Knife', kind: 'area', area: { shape: 'emanation', feet: 5, from: 'target' }, ability: 'Dexterity', dice: '2d6', type: 'Cold',
    attack: { dice: '1d10', type: 'Piercing' },
  },
  'Identify': { short: 'Identify', kind: 'gm' },
  'Illusory Script': { short: 'Script', kind: 'gm' },
  'Inflict Wounds': { short: 'Inflict', kind: 'save', ability: 'Constitution', dice: '2d10', type: 'Necrotic', half: true },
  'Jump': { short: 'Jump', kind: 'lasting', on: 'other', effect: { leap: { feet: 30, cost: 10 } } },
  'Longstrider': { short: 'Stride', kind: 'lasting', on: 'other', effect: { speedBonus: 10 } },
  'Mage Armor': { short: 'Armor', kind: 'lasting', on: 'other', effect: { baseAc: 13 } },
  'Magic Missile': { short: 'Missile', kind: 'missiles', dice: '1d4+1', count: 3, type: 'Force' },
  'Protection from Evil and Good': {
    short: 'Protect', kind: 'lasting', on: 'other', effect: { protectedFrom: ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'] },
  },
  'Purify Food and Drink': { short: 'Purify', kind: 'gm' },
  'Ray of Sickness': { short: 'Sickness', kind: 'attack', dice: '2d8', type: 'Poison', rider: { conditions: ['poisoned'], rounds: null, until: 2 } },
  'Sanctuary': { short: 'Sanctuary', kind: 'gm' },
  'Searing Smite': { short: 'Sear', kind: 'smite', dice: '1d6', type: 'Fire', burn: { dice: '1d6', type: 'Fire' }, melee: true },
  'Shield of Faith': { short: 'Faith', kind: 'lasting', on: 'other', effect: { acBonus: 2 } },
  'Silent Image': { short: 'Image', kind: 'gm' },
  'Sleep': {
    short: 'Sleep', kind: 'area', area: { shape: 'sphere', feet: 5, from: 'target' }, ability: 'Wisdom', choice: true,
    rider: { conditions: ['incapacitated'], rounds: 10, held: true, repeat: { then: ['unconscious'] }, onDamage: 'ends', sleeps: true },
  },
  'Speak with Animals': { short: 'Animals', kind: 'gm' },
  'Thunderwave': {
    short: 'Thunder', kind: 'area', area: { shape: 'cube', feet: 15, from: 'self' }, ability: 'Constitution', dice: '2d8', type: 'Thunder', half: true,
    push: 10,
  },
  'Unseen Servant': { short: 'Servant', kind: 'gm' },
}
