/**
 * The 5e system's ready-made characters, as Foundry's 5e system ships its Starter Heroes: a Level 1
 * character of six of the SRD's classes, each a different species and background, made by the same
 * answers a player gives, so a player can start one at once or change any of its choices. They are
 * this game's own characters, built from SRD 5.2.1 rules alone. Each takes a starter doll as its portrait, its
 * token the portrait, standing on a pawn.
 */
import { dollPicture } from '@crit-fumble/core-engine/config/dolls'
import type { CreationAnswers } from '@crit-fumble/core-engine/types/creation'
import type { Pregen } from '@crit-fumble/core-engine/types/system/system'

/** A pregen drawn as a starter doll (owner, 2026-11-30: Dungeon Crawl Stone Soup's player tiles), as its portrait and its token. */
const look = (doll: string): CreationAnswers => ({ 'look-portrait': dollPicture(doll), 'look-token': 'same', 'look-figure': ['pawn'] })
const array = (scores: [number, number, number, number, number, number]): CreationAnswers[string] => ({
  method: 'standard-array',
  scores: { Strength: scores[0], Dexterity: scores[1], Constitution: scores[2], Intelligence: scores[3], Wisdom: scores[4], Charisma: scores[5] },
})

export const PREGENS: readonly Pregen[] = [
  {
    id: 'tamsin-vale', name: 'Tamsin Vale',
    answers: {
      'class': ['Fighter'], 'class-skills': ['Perception', 'Survival'], 'class-kit': ['A'], 'masteries': ['Greatsword', 'Flail', 'Javelin'],
      'fighting-style': ['Great Weapon Fighting'], 'background': ['Soldier'], 'increase': ['two-one'], 'increase-two': ['Strength'],
      'increase-one': ['Constitution'], 'background-kit': ['A'], 'background-tool': ['Dice'], 'languages': ['Dwarvish', 'Giant'],
      'species': ['Human'], 'size': ['Medium'], 'trait-Skillful': ['Insight'], 'trait-Versatile': ['Savage Attacker'],
      'scores': array([15, 13, 14, 8, 12, 10]), 'alignment': ['Lawful Good'],
      'backstory': 'Ten years in a border company taught Tamsin to hold a line and keep her friends behind it.',
      ...look('human-fighter'),
    },
  },
  {
    id: 'pell-underbough', name: 'Pell Underbough',
    answers: {
      'class': ['Rogue'], 'class-skills': ['Acrobatics', 'Deception', 'Investigation', 'Perception'], 'class-kit': ['A'], 'masteries': ['Dagger', 'Shortsword'],
      'class-language': ['Undercommon'], 'expertise': ['Stealth', 'Perception'], 'background': ['Criminal'], 'increase': ['two-one'],
      'increase-two': ['Dexterity'], 'increase-one': ['Constitution'], 'background-kit': ['A'], 'languages': ['Halfling', 'Elvish'],
      'species': ['Halfling'], 'scores': array([8, 15, 14, 13, 12, 10]), 'alignment': ['Chaotic Good'],
      'backstory': 'Pell picked the wrong pocket in the wrong city, and has been a step ahead of its watch ever since.',
      ...look('halfling-rogue'),
    },
  },
  {
    id: 'orsa-deepdelve', name: 'Orsa Deepdelve',
    answers: {
      'class': ['Cleric'], 'class-skills': ['Insight', 'Medicine'], 'class-kit': ['A'], 'order': ['Protector'],
      'cantrips': ['Guidance', 'Sacred Flame', 'Spare the Dying'], 'prepared': ['Bless', 'Cure Wounds', 'Guiding Bolt', 'Shield of Faith'],
      'background': ['Acolyte'], 'increase': ['two-one'], 'increase-two': ['Wisdom'], 'increase-one': ['Charisma'], 'background-kit': ['A'],
      'background-feat-cantrips': ['Light', 'Thaumaturgy'], 'background-feat-spell': ['Healing Word'], 'background-feat-ability': ['Wisdom'],
      'languages': ['Dwarvish', 'Giant'], 'species': ['Dwarf'], 'scores': array([14, 8, 13, 10, 15, 12]), 'alignment': ['Lawful Good'],
      'backstory': 'Orsa kept the shrine lamps of a deep hold lit through a long siege, and goes now where the lamps cannot reach.',
      ...look('dwarf-cleric'),
    },
  },
  {
    id: 'ilwen-ashgrove', name: 'Ilwen Ashgrove',
    answers: {
      'class': ['Wizard'], 'class-skills': ['Arcana', 'Investigation'], 'class-kit': ['A'], 'cantrips': ['Fire Bolt', 'Mage Hand', 'Light'],
      'spellbook': ['Detect Magic', 'Feather Fall', 'Mage Armor', 'Magic Missile', 'Shield', 'Sleep'],
      'prepared': ['Mage Armor', 'Magic Missile', 'Shield', 'Sleep'], 'background': ['Sage'], 'increase': ['two-one'], 'increase-two': ['Intelligence'],
      'increase-one': ['Constitution'], 'background-kit': ['A'], 'background-feat-cantrips': ['Prestidigitation', 'Ray of Frost'],
      'background-feat-spell': ['Find Familiar'], 'background-feat-ability': ['Intelligence'], 'languages': ['Elvish', 'Draconic'],
      'species': ['Elf'], 'lineage': ['High Elf'], 'lineage-ability': ['Intelligence'], 'trait-Keen Senses': ['Perception'],
      'scores': array([8, 14, 13, 15, 12, 10]), 'alignment': ['Neutral Good'],
      'backstory': 'Ilwen left a quiet library with one unanswered question in a margin, and means to answer it in person.',
      ...look('elf-wizard'),
    },
  },
  {
    id: 'korrin-stonebrow', name: 'Korrin Stonebrow',
    answers: {
      'class': ['Barbarian'], 'class-skills': ['Perception', 'Survival'], 'class-kit': ['A'], 'masteries': ['Greataxe', 'Handaxe'],
      'background': ['Soldier'], 'increase': ['two-one'], 'increase-two': ['Strength'], 'increase-one': ['Constitution'], 'background-kit': ['A'],
      'background-tool': ['Playing cards'], 'languages': ['Giant', 'Orc'], 'species': ['Goliath'], 'lineage': ['Stone’s Endurance'],
      'scores': array([15, 13, 14, 8, 12, 10]), 'alignment': ['Chaotic Neutral'],
      'backstory': 'Korrin carried a mountain clan\'s banner down to the lowland wars, and lost the banner but not the habit of charging.',
      ...look('human-barbarian'),
    },
  },
  {
    id: 'sefa-thornwick', name: 'Sefa Thornwick',
    answers: {
      'class': ['Ranger'], 'class-skills': ['Nature', 'Stealth', 'Survival'], 'class-kit': ['A'], 'masteries': ['Longbow', 'Scimitar'],
      'prepared': ['Hunter’s Mark', 'Cure Wounds'], 'background': ['Criminal'], 'increase': ['two-one'], 'increase-two': ['Dexterity'],
      'increase-one': ['Constitution'], 'background-kit': ['A'], 'languages': ['Elvish', 'Goblin'], 'species': ['Elf'], 'lineage': ['Wood Elf'],
      'lineage-ability': ['Wisdom'], 'trait-Keen Senses': ['Perception'], 'scores': array([10, 15, 13, 8, 14, 12]), 'alignment': ['Neutral'],
      'backstory': 'Sefa poached a lord\'s deer for a hungry village, and has lived in the wild margins of maps since.',
      ...look('elf-ranger'),
    },
  },
]
