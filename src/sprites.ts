/**
 * The 2D actor each stat block stands as by default (owner, 2026-11-30; @crit-fumble/core-engine/constants/sprites): its Dungeon Crawl Stone
 * Soup tile, as dcss-monsters.json chooses one for each SRD monster (the same creature, or the closest look-alike); where DCSS
 * has none fit to show it, the 1-Bit Pack's sprite its name says (a Riding Horse a horse), else one for its creature type.
 */
import { readFileSync } from 'node:fs'
import { dcssMonster, spritePath } from '@crit-fumble/core-engine/constants/sprites'

/** Each SRD monster's DCSS tile, by its id: a path in the release's `mon/` folder, or null for none fit. */
const DCSS: Readonly<Record<string, string | null>> = JSON.parse(readFileSync(new URL('./dcss-monsters.json', import.meta.url), 'utf8'))

/** Words in a stat block's name and the sprite they call for, the first that matches winning. */
const BY_NAME: readonly (readonly [RegExp, string])[] = [
  [/horse|pony|mule|camel|elephant|mammoth|elk|deer|pegasus|unicorn/i, 'horse'],
  [/wolf|dog|mastiff|jackal|hyena|hound/i, 'dog'], [/cat|lion|tiger|panther|leopard/i, 'cat'], [/rat\b|weasel/i, 'rat'],
  [/bat\b/i, 'bat'], [/snake|serpent|naga/i, 'snake'], [/crocodile|lizard|basilisk|salamander/i, 'crocodile'],
  [/bear|owlbear/i, 'bear'], [/boar|pig/i, 'pig'], [/ox\b|cow|bull\b|goat/i, 'cow'], [/ape\b|gorilla/i, 'ogre'],
  [/hawk|eagle|owl|raven|vulture|bird|roc|griffon|hippogriff/i, 'bird'], [/octopus|squid|kraken/i, 'kraken'],
  [/spider/i, 'spider'], [/scorpion/i, 'scorpion'], [/crab/i, 'crab'], [/bee|wasp|centipede|insect|swarm/i, 'insect'],
  [/frog|toad/i, 'frogfolk'], [/skeleton|lich/i, 'skeleton'], [/zombie|ghoul|ghast/i, 'zombie'], [/mummy/i, 'mummy'],
  [/ghost|specter|wraith|shadow|banshee|will-o/i, 'ghost'], [/goblin|hobgoblin|bugbear|kobold/i, 'goblin'], [/orc\b/i, 'orc'],
  [/troll/i, 'troll'], [/ogre|ettin/i, 'ogre'], [/giant|cyclops/i, 'giant'], [/golem|animated|homunculus/i, 'golem'],
  [/imp\b|quasit|sprite|pixie/i, 'imp'], [/devil|demon|fiend|bone|hell/i, 'devil'], [/ooze|jelly|pudding|cube/i, 'slime'],
  [/guard|knight|soldier|veteran|warrior/i, 'guard'], [/mage|archmage|wizard/i, 'wizard'], [/priest|cultist|acolyte/i, 'priest'],
  [/bandit|thug|pirate|spy|assassin/i, 'bandit'], [/noble|king|queen/i, 'king'], [/scout|hunter/i, 'scout'],
]

/** A creature type's sprite, where its name calls for none. */
const BY_TYPE: Readonly<Record<string, string>> = {
  Aberration: 'eye-beast', Beast: 'dog', Celestial: 'monk', Construct: 'automaton', Dragon: 'crocodile', Elemental: 'blob', Fey: 'elf',
  Fiend: 'devil', Giant: 'giant', Humanoid: 'commoner', Monstrosity: 'ogre', Ooze: 'slime', Plant: 'blob', Undead: 'bones',
}

/** The 1-Bit sprite a stat block stands as, by its name and its creature type. */
export function spriteOf(name: string, type: string): string {
  return BY_NAME.find(([words]) => words.test(name))?.[1] ?? BY_TYPE[type] ?? 'commoner'
}

/** The picture a stat block stands as, by its id, its name and its creature type. */
export function pictureOf(id: string, name: string, type: string): string {
  const tile = DCSS[id]
  return tile ? dcssMonster(tile) : spritePath(spriteOf(name, type))
}
