/**
 * A character or a creature in play: what its sheet or its stat block gives it, and what play changes (rules/character/state.ts makes one).
 * The engine keeps it and never looks inside.
 */
import type { OwnSpeeds } from '@crit-fumble/core-engine/types/movement'
import type { CoverId } from './combat.ts'
import type { Busy, Carried, Hands } from './equipment.ts'
import type { Jumping, Pace } from './movement.ts'
import type { Ability } from './sources.ts'

/**
 * Something lasting on a character: a spell's effect, by the spell's name, with the rounds it has
 * left (null for none it runs out in), whether it holds its caster's concentration, the feet it adds
 * to the character's Speed, and the verbs it lets the character take while it lasts.
 */
export type Effect = {
  name: string; roundsLeft: number | null; concentration: boolean; speedBonus: number; grants: string[]
  /** Held by another's Concentration, by its id: it ends as soon as that one's does (rules/combat/actions.ts `settle`). */
  heldBy?: string
  /**
   * Lasting while one's turns start so many more times, by its id (1: "until the start of your next turn"); or, `at` 'end',
   * while they end so many more times (1 on the one it lies on: "before the end of its next turn").
   */
  until?: { id: string; turns: number; at?: 'end' }
  /**
   * A saving throw it makes at the end of each of its turns against the effect (Hideous Laughter, Sleep), one made ending it;
   * one failed, the conditions it gives become `then`'s, with no more saves (Sleep's Unconscious).
   */
  repeatSave?: { ability: Ability; dc: number; then?: string[] }
  /** Taking damage ends it (Sleep), or calls its repeated save at Advantage (Hideous Laughter). */
  onDamage?: 'ends' | 'save'
  /** The next attack roll it makes has Disadvantage (Vicious Mockery); it makes no Opportunity Attacks (Shocking Grasp). */
  nextAttackDisadvantage?: boolean
  noOpportunityAttacks?: boolean
  /** A spell of a minute or more being cast (`gm`'s text, the slot to spend): its Action each turn, and its Concentration. */
  casting?: { spell: string; slot: boolean }
  /** The conditions it gives, and those it keeps off. */
  conditions?: string[]
  immune?: string[]
  /** Dice added to its attack rolls and saving throws (Bless "1d4", Bane "-1d4"), and to its ability checks (Guidance). */
  d20?: string
  checkDie?: string
  /** Its Armor Class: a bonus, or a base with its Dexterity (Mage Armor's 13) while it wears no armor. */
  acBonus?: number
  baseAc?: number
  /** Damage its weapon hits add (Divine Favor); damage it takes cut by dice (Resistance). */
  weaponDamage?: { dice: string; type: string }
  reduce?: string
  /** Heroism: Temporary Hit Points of its caster's spellcasting modifier as each of its turns starts. */
  heroism?: boolean
  tempEachTurn?: number
  /** Attackers of these creature types have Disadvantage on it (Protection from Evil and Good). */
  protectedFrom?: string[]
  /** Healing does nothing (Chill Touch); attacks on it have Advantage once (Guiding Bolt, Faerie Fire); it cannot be Invisible (Starry Wisp). */
  noHealing?: boolean
  marked?: boolean
  /** Faerie Fire: attacks on it have Advantage while it lasts, and it cannot be Invisible. */
  outlined?: boolean
  visible?: boolean
  /** The Jump spell: once on each of its turns it may jump up to `feet` by spending `cost` feet of movement (rules/movement/jumping.ts). */
  leap?: { feet: number; cost: number }
  /** Hex: the ability its checks are made at Disadvantage with. */
  hexedAbility?: Ability
  /** Shillelagh: a Club or Quarterstaff with its spellcasting ability and a d8. */
  shillelagh?: boolean
  /** Damage as each of its turns starts (Searing Smite, Ensnaring Strike), ended by a saving throw against a DC if it has one. */
  burn?: { dice: string; type: string; save?: { ability: Ability; dc: number } }
}

/**
 * An attack it makes: an id, its name, its attack bonus, its reach in feet if it is a melee attack,
 * its range in feet if it is thrown or shot, and each damage a hit deals (dice, a flat amount added,
 * and the type).
 */
export type Attack = {
  id: string
  name: string
  bonus: number
  reach?: number
  range?: { normal: number; long?: number }
  damage: { dice: string | null; flat: number; type: string }[]
  /**
   * A weapon's attack: the ability it is made with and that ability's modifier, whether the weapon is Finesse or Ranged
   * (for Sneak Attack), and its mastery property where the attacker has it.
   */
  weapon?: { ability: 'Strength' | 'Dexterity'; mod: number; finesseOrRanged: boolean; mastery: string | null }
}

export type State = {
  speed: number
  /** Its Speeds of its own for other ways of moving (a Fly Speed), in feet; climbing and swimming without one cost a foot more a foot. */
  speeds: OwnSpeeds
  /** Its size (config/sizes.ts's SIZES): a character's species', a creature's stat block's. */
  size: string
  proficiencyBonus: number
  /** Its six ability scores, as its sheet or its Actor gives them; none for a creature. */
  abilities?: Record<Ability, number>
  /** Its Strength and Dexterity modifiers, for its attacks and its Armor Class, and the scores, for Heavy weapons and armor. */
  strength: number
  dexterity: number
  scores: { strength: number; dexterity: number; constitution?: number }
  /** Its six ability modifiers and Intelligence score; its saving throw bonuses; its skill bonuses, every skill's. */
  mods: Record<Ability, number>
  intelligence: number
  saves: Record<Ability, number>
  skills: Record<string, number>
  /** A creature's type (a Beast, a Fey), which says what knows of it; null for a player's character. */
  type: string | null
  initiative: number
  exhaustion: number
  /** The names of its features and traits, which say what verbs it has. */
  features: string[]
  /** What its stat block says of its jumps (rules/movement/jumping.ts); and whether it took a leap this turn, the Jump spell's or its Leap. */
  jumping?: Jumping
  leapt?: boolean
  /** The spells it can cast that this game plays, by name. */
  spells: string[]
  /** Its spell attack bonus, its spell save DC and its spellcasting ability's modifier; null for one who casts none. */
  casting: { attack: number; dc: number; mod: number } | null
  /**
   * Its spell slots, how many are spent, whether one was spent this turn, and whether they are Pact Magic's, back after a
   * Short Rest; null for one who casts no spells with slots.
   */
  slots: { level: number; most: number; spent: number; thisTurn?: boolean; pact?: boolean } | null
  /**
   * Its Hit Point Dice: the die, how many it has, and how many are spent; none for a creature. A Short Rest under way: the
   * Hit Points it will regain, and the dice it rolled.
   */
  hitDice?: { die: number; most: number; spent: number } | null
  /**
   * A rest under way (rules/character/rests.ts), by its world's clock in seconds: its kind; when it began or was resumed (`from`) and when
   * it was last told the time (`at`); the seconds it had before it was resumed and those it needs in all, and how often it
   * was interrupted; a Long Rest's watch, whether now and for how long in all, and its walking; a Short Rest's Hit Point
   * Dice spent and the Hit Points they give when it is done.
   */
  resting?: {
    kind: 'short' | 'long'; from: number; at: number; before: number; needs: number; interruptions: number
    watching: boolean; watched: number; exerted: number; healed: number; spent: number
  } | null
  /** A Long Rest interrupted, which may be resumed: the seconds it had, how often it was interrupted, and its watch so far. */
  paused?: { before: number; interruptions: number; watched: number } | null
  /** Its lights, by name: whether each is lit, and the rounds it has left to burn (rules/equipment/lights.ts); a Hooded Lantern's hood lowered. */
  lights?: Record<string, { lit: boolean; left: number }>
  hoodDown?: boolean
  /** The game time its last Long Rest ended, in seconds: another waits 16 hours from it. */
  longRestEnded?: number
  /** The pace it travels at on a map travelers cross, for the checks the pace weighs on (Travel Pace); none off such a map. */
  travelPace?: Pace | null
  /** The seconds it has traveled at a travel pace since its last Long Rest ended, for Extended Travel (rules/movement/travel.ts). */
  traveled?: number
  effects: Effect[]
  hp: { value: number; max: number }
  /** Its Armor Class now: a character's from what it wears (rules/equipment/gear.ts), a creature's its stat block's (`fixedAc`). */
  ac: number
  fixedAc: number | null
  /** Unarmored Defense: the other modifier it adds, and whether a Shield keeps it; null without the feature. */
  unarmored: { extra: number; withShield: boolean } | null
  /** Its attacks that need no hand: a creature's stat-block attacks that are no SRD weapon (a Bite). A character has none. */
  attacks: Attack[]
  /** What it carries, what is in its hands, the armor it wears, and the armor or Shield it is putting on or taking off. */
  gear: Carried[]
  hands: Hands
  worn: string | null
  /** A character's weapon and armor training as its sheet gives them, for what it is given in play; a creature has none. */
  training?: { weapons: string; armor: string }
  busy: Busy | null
  /** The weapons drawn or stowed this round. */
  handled: number
  /** The Light weapon it made the Attack action with this round, which lets an Off-Hand Attack follow; null for none. */
  attacked: string | null
  twoWeaponFighting: boolean
  /** Whether it has taken its Reaction since its last round's end. */
  reactionSpent: boolean
  /** The Prone condition: lying down until it stands up, for half its Speed; and whether it stood up this turn, which that cost. */
  prone: boolean
  stoodUp?: boolean
  /** The Grappled condition: who holds it, by id, and the DC to escape. */
  grappled: { by: string; dc: number } | null
  /** Distracted by a Help: the next attack roll on it by anyone but the helper (by id) has Advantage, until the helper's next turn starts. */
  distracted: { by: string } | null
  /** Helped by an ally (by id): its next ability check has Advantage, until the helper's next turn starts. */
  helped?: { by: string } | null
  /** The ways it has refused to be urged, each by who urged it and how, and the game time it will hear that again. */
  refused: { way: string; until: number }[]
  /** The feet of Speed Heavy armor it lacks the Strength for costs it. */
  armorSlow: number
  /** A creature's Multiattack: its attacks by id and how many of each; null for none. */
  multiattack: { attack: string; count: number }[] | null
  /** Its class and level, and its class table's numbers at that level for its features ("Rage Damage": "+2", "Sneak Attack": "1d6"). */
  className?: string
  level?: number
  columns?: Record<string, string>
  /** Its features' limited uses, by name: how many, how many are spent, and what a Short Rest gives back (one, or all). */
  uses?: Record<string, { most: number; spent: number; short?: 'one' | 'all' }>
  /** Lay On Hands: the Hit Points left in its pool. */
  pool?: number
  /** The weapons whose mastery properties it uses, by name. */
  masteries?: string[]
  /** Temporary Hit Points, lost before its Hit Points; Heroic Inspiration held; Giant Ancestry's boon (its lineage's name); Savage Attacker used this turn. */
  tempHp?: number
  heroic?: boolean
  ancestry?: string | null
  savageUsed?: boolean
  /** How far it sees in Darkness (Darkvision), perceives without sight (Blindsight) and sees through Darkness and invisibility (Truesight), in feet. */
  senses?: { darkvision: number; blindsight: number; truesight?: number }
  /** Raging: the rounds it may still last, and whether it was kept going since its last turn. */
  rage?: { rounds: number; kept: boolean } | null
  /** A Bardic Inspiration die it holds, from another, by its faces ("d6"). */
  inspired?: { die: string } | null
  /** Sneak Attack dealt this turn; the creature its Hunter's Mark marks, by id. */
  sneakUsed?: boolean
  marking?: string | null
  /** The creature it hit with a weapon this turn, for a smite cast right after; the one its Hex curses. */
  lastHit?: { id: string; melee: boolean; critical: boolean } | null
  hexing?: string | null
  /**
   * Weapon masteries: Sapped by one (Disadvantage on its next attack roll), Slowed by one (10 feet of Speed), each until
   * that one's next turn; and Vex's Advantage on one, for the turns left.
   */
  sapped?: string | null
  slowed?: string | null
  vexing?: { on: string; turns: number } | null
  /**
   * The conditions set on it by a Game Master or a rule, by id (rules/combat/conditions.ts), beside those that follow from play; and
   * those it is immune to, by name.
   */
  conditions?: string[]
  conditionImmunities?: string[]
  /** The degree of cover a Game Master set on it, whatever the way (rules/combat/cover.ts), in place of what is measured. */
  cover?: CoverId | null
  /** Damage types it takes half of, none of, and double of. */
  resistances: string[]
  immunities: string[]
  vulnerabilities: string[]
  /** A monster dies at 0 Hit Points; a player's character falls Unconscious and makes death saves. */
  monster: boolean
  deathSaves: { successes: number; failures: number }
  /** At 0 Hit Points with three successes: stable, making no more death saves. */
  stable: boolean
  dead: boolean
}
