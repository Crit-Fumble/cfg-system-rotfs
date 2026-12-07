/**
 * How much of the SRD 5.2.1 this game plays, entry by entry of the compendium (config/compendium.ts): played
 * (the server carries the rule out), partly played (what is missing said), or text only (its data is
 * here, its rule not yet). An entry not named below takes its kind's default. This is the list of what
 * is still to build; PlayTable's `/lab/srd.html` shows it, and config/coverage.test.ts checks every
 * entry named exists and every file named for where it is played is there.
 */
import type { Coverage } from '@crit-fumble/core-engine/types/system/info'
import { SPELL_EFFECTS } from './spell-effects.ts'

const played = (where: string, note?: string): Coverage => ({ status: 'played', where, ...(note ? { note } : {}) })
const partly = (where: string, note: string): Coverage => ({ status: 'partial', where, note })

/** Each kind's own default, for an entry not named. */
export const KIND_DEFAULT: Readonly<Record<string, Coverage>> = {
  'species': played('rules/character/creation.ts', 'Made in character creation; its traits are listed under Species Traits.'),
  'backgrounds': played('rules/character/creation.ts'),
  'classes': partly('rules/character/sheet.ts', 'Made at level 1; its features are listed under Class Features.'),
  'feats': { status: 'text' },
  'skills': played('rules/combat/checks.ts'),
  'languages': played('rules/character/choices.ts'),
  'alignments': played('rules/character/creation.ts'),
  'weapons': partly('rules/equipment/gear.ts', 'Attacks, properties, training and masteries (mastery.ts) play; the Loading property and Cleave do not yet.'),
  'armor': played('rules/equipment/gear.ts', 'Armor Class, training, Strength, donning and Stealth Disadvantage.'),
  'monsters': partly('rules/character/state.ts',
    'Armor Class, Initiative, Hit Points, Speeds, saves, skills, damage defenses, attacks, Multiattack and the jumping traits (Leap, Standing '
    + 'Leap, Running Leap, Jumper) play; other traits, '
    + 'saving-throw actions, Recharge and uses, reactions, legendary actions and spellcasting do not yet. Senses and condition immunities play.'),
}

/** What is missing from each spell that plays but partly, beside the gaps every area spell shares. */
const SPELL_GAPS: Readonly<Record<string, string>> = {
  'Chromatic Orb': 'The orb does not leap.',
  'Dissonant Whispers': 'The flight its Reaction makes is not played.', 'Ensnaring Strike': 'Tearing free by an action is not played.',
  'Guidance': 'Its die goes on any ability check, not one skill\'s.', 'Hideous Laughter': 'Prone ends with it.',
  'Produce Flame': 'Its light is not shed yet.', 'Resistance': 'Any damage type, not one chosen, and not once a turn.',
  'Sleep': 'Shaking one awake, someone\'s action within 5 feet, is not played.', 'Sorcerous Burst': 'Its 8s do not explode.',
  'Starry Wisp': 'Its light is not shed yet.', 'Grease': 'Prone as it is cast; its slick ground is not laid.',
  'Entangle': 'Its Difficult Terrain and tearing free are not laid.', 'Command': 'The save is played; the command\'s effect goes to the Game Master.',
}

/** A spell's id, as the SRD's parsers make one from its name (tools/srd/text.ts); the compendium cannot be read here, which reads this. */
const spellId = (name: string): string => name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** A ledger row for each spell the table shapes: those left to the Game Master and those with gaps partly played. */
function spellRows(): Record<string, Coverage> {
  const rows: Record<string, Coverage> = {}
  for (const [name, effect] of Object.entries(SPELL_EFFECTS)) {
    const id = spellId(name)
    const area = effect.kind === 'area' ? 'Aimed at a creature, not at a point or a square of the map.' : ''
    const gap = [SPELL_GAPS[name] ?? '', area].filter(Boolean).join(' ')
    rows[id] = effect.kind === 'gm'
      ? partly('rules/magic/spells/spells.ts', 'Cast and logged; its effect goes to the Game Master to resolve.')
      : gap ? partly('rules/magic/spells/spells.ts', gap) : played('rules/magic/spells/spells.ts')
  }
  for (const name of ['Shield', 'Hellish Rebuke', 'Feather Fall']) rows[spellId(name)] = { status: 'text', note: 'A Reaction: not offered yet.' }
  rows['hunters-mark'] = played('rules/character/features.ts', 'Cast by Favored Enemy, or with a slot.')
  return rows
}

/** The entries played or partly played, by kind and id. */
const LEDGER: Readonly<Record<string, Readonly<Record<string, Coverage>>>> = {
  'glossary': {
    'ability-check': played('rules/combat/checks.ts'),
    'ability-score-and-modifier': played('rules/character/state.ts'),
    'action': played('rules/combat/actions.ts'),
    'advantage': played('rules/combat/checks.ts'),
    'ally': partly('rules/movement/walking.ts', 'The party and hostile sides; Help does not ask for an ally yet.'),
    'armor-class': played('rules/equipment/gear.ts'),
    'armor-training': played(
      'rules/equipment/gear.ts',
      'In armor untrained, Disadvantage with Strength and Dexterity and no spells; an untrained Shield gives no AC.',
    ),
    'attack': played('rules/combat/attacks.ts'),
    'attack-roll': played('rules/combat/combat.ts'),
    'attitude': partly(
      'rules/combat/standard-actions.ts',
      'A creature\'s side stands for its attitude: the party\'s Friendly, hostile Hostile, any other Indifferent.',
    ),
    'bonus-action': played('rules/combat/actions.ts'),
    'cantrip': played('rules/magic/spells/spells.ts'),
    'character-sheet': played('rules/character/sheet.ts'),
    'climbing': partly('rules/movement/walking.ts', 'A foot more a foot; the DC 15 Athletics check for a slippery surface is not asked.'),
    'concentration': played('rules/combat/combat.ts'),
    'condition': played('rules/combat/conditions.ts'),
    'cover': played('rules/combat/cover.ts', 'Measured from where an attack or an effect comes; a Game Master sets any degree on the token HUD.'),
    'blinded': partly(
      'rules/combat/conditions.ts',
      'It sees only by Blindsight (senses.ts); other ability checks that need sight do not fail by themselves yet.',
    ),
    'blindsight': played('rules/movement/senses.ts'),
    'truesight': partly(
      'rules/movement/senses.ts',
      'It sees through Darkness and sees the Invisible; illusions, transformations and the Ethereal Plane are not played.',
    ),
    'bright-light': played('rules/movement/senses.ts'),
    'darkness': played('rules/movement/senses.ts'),
    'darkvision': played('rules/movement/senses.ts'),
    'dim-light': played('rules/movement/senses.ts'),
    'heavily-obscured': partly('rules/combat/standard-actions.ts',
      'Seeing into it is not seeing (hide there; unseen attackers and targets; not found by a Search); fog and foliage are not laid yet.'),
    'lightly-obscured': partly(
      'rules/combat/standard-actions.ts',
      'Disadvantage on a Search against one in it; other Perception checks by sight are not judged yet.',
    ),
    'charmed': partly('rules/combat/conditions.ts', 'Set and shown; no charmer is kept yet, so it changes nothing in play.'),
    'deafened': partly('rules/combat/conditions.ts', 'Set and shown; ability checks that need hearing do not fail by themselves yet.'),
    'frightened': partly('rules/combat/conditions.ts', 'Disadvantage wherever its source is, and it may still move closer: no source is kept yet.'),
    'paralyzed': played('rules/combat/conditions.ts'),
    'petrified': played('rules/combat/conditions.ts'),
    'poisoned': played('rules/combat/conditions.ts'),
    'restrained': played('rules/combat/conditions.ts'),
    'stunned': played('rules/combat/conditions.ts'),
    'short-rest': played('rules/character/rests.ts', 'Its hour passes for the table as it finishes; Initiative, damage or a spell interrupts it before.'),
    'hit-point-dice': played('rules/character/rests.ts'),
    'temporary-hit-points': played('rules/combat/combat.ts'),
    'heroic-inspiration': partly('rules/combat/checks.ts', 'Spent by itself on a failed D20 Test; it cannot be given to another yet.'),
    'crawling': played('rules/movement/walking.ts'),
    'creature-type': played('rules/combat/standard-actions.ts'),
    'critical-hit': played('rules/combat/combat.ts'),
    'd20-test': played('rules/combat/checks.ts'),
    'damage': played('rules/combat/combat.ts'),
    'damage-roll': played('rules/combat/combat.ts'),
    'damage-types': played('rules/combat/combat.ts'),
    'dash': played('rules/movement/walking.ts'),
    'dead': partly('rules/combat/combat.ts', 'No coming back from it yet.'),
    'death-saving-throw': played('rules/combat/combat.ts'),
    'difficult-terrain': played('rules/movement/movement.ts'),
    'difficulty-class': played('rules/combat/checks.ts'),
    'disadvantage': played('rules/combat/checks.ts'),
    'disengage': played('rules/combat/standard-actions.ts'),
    'dodge': partly('rules/combat/attacks.ts', 'An attacker it cannot see is not excepted, and the Grapple and Shove save gets no Advantage.'),
    'enemy': played('rules/movement/walking.ts'),
    'exhaustion': played('rules/combat/conditions.ts', 'Its D20 Test penalty and Speed, a level lost on a Long Rest, and death at 6.'),
    'expertise': played('rules/character/sheet.ts'),
    'falling': partly('rules/movement/walking.ts', 'Falling into water, the Reaction to halve it, is not played yet.'),
    'friendly': played('rules/combat/standard-actions.ts'),
    'grappled': partly('rules/combat/standard-actions.ts', 'Dragging is not played yet.'),
    'grappling': partly('rules/combat/standard-actions.ts', 'A free hand is wanted, but the grapple does not keep it busy yet.'),
    'hazard': partly('rules/movement/walking.ts', 'Falling only.'),
    'healing': played('rules/combat/combat.ts'),
    'help': partly('rules/combat/standard-actions.ts', 'The skill assisted is not chosen: the ally\'s next ability check of any skill takes it.'),
    'hide': partly('rules/combat/standard-actions.ts', 'Out of every foe\'s sight however far, the dark included; it does not read cover yet.'),
    'high-jump': partly(
      'rules/movement/jumping.ts',
      'Straight up, in the map\'s height steps: it holds on where it can climb. Reach above the head is not played yet.',
    ),
    'hit-points': played('rules/combat/combat.ts'),
    'hostile': played('rules/combat/standard-actions.ts'),
    'immunity': played('rules/combat/combat.ts'),
    'incapacitated': partly('rules/combat/conditions.ts',
      'No action, Bonus Action, Reaction or Concentration; it holds no one and threatens no shot. It may still speak: chat is not stopped.'),
    'indifferent': played('rules/combat/standard-actions.ts'),
    'influence': partly('rules/combat/standard-actions.ts',
      'The player picks the way to urge; the creature\'s events decide what comes of it, or with none the Game Master. A failure bars that way a day.'),
    'initiative': played('rules/combat/actions.ts'),
    'invisible': played(
      'rules/movement/senses.ts',
      'Seen only by Blindsight or Truesight: its attack edges follow from sight, and spells on a creature seen refuse it.',
    ),
    'jumping': played('rules/movement/jumping.ts'),
    'long-jump': played(
      'rules/movement/jumping.ts',
      'A low obstacle is clutter or a prop leapt over; its check is the Game Master\'s option in World Settings.',
    ),
    'long-rest': partly('rules/character/rests.ts', 'Its 8 hours pass for the table and another waits 16; taken at once, nothing interrupts it.'),
    'magic': partly('rules/magic/spells/spells.ts', 'Every cantrip and level-1 spell a character may have plays; Reactions and higher levels do not yet.'),
    'area-of-effect': partly(
      'rules/movement/areas.ts',
      'Cones, Cubes, Spheres and Emanations, aimed at a creature; Lines and Cylinders, and aiming at a point, do not yet.',
    ),
    'cone': partly('rules/movement/areas.ts', '15 feet long only.'),
    'cube': played('rules/movement/areas.ts'),
    'sphere': played('rules/movement/areas.ts'),
    'emanation': played('rules/movement/areas.ts'),
    'monster': played('rules/character/state.ts'),
    'occupied-space': played('rules/movement/walking.ts'),
    'opportunity-attacks': played('rules/combat/actions.ts'),
    'player-character': played('rules/character/sheet.ts'),
    'proficiency': played('rules/character/sheet.ts'),
    'prone': played('rules/combat/standard-actions.ts'),
    'reach': played('rules/combat/attacks.ts'),
    'reaction': played('rules/combat/actions.ts'),
    'ready': partly('rules/combat/actions.ts', 'An attack on one coming into reach only.'),
    'resistance': played('rules/combat/combat.ts'),
    'round-down': played('rules/combat/combat.ts'),
    'save': played('rules/combat/checks.ts'),
    'saving-throw': played('rules/character/state.ts'),
    'search': partly('rules/combat/standard-actions.ts', 'Perception for hidden creatures only, by the searcher\'s own sight.'),
    'size': partly('rules/movement/walking.ts', 'An area of effect laid from a creature larger than a square: none casts one yet.'),
    'skill': played('rules/character/sheet.ts'),
    'speed': played('rules/movement/walking.ts'),
    'spell': partly('rules/magic/spells/spells.ts', 'Cantrips and level-1 spells play.'),
    'spell-attack': played('rules/magic/spells/spells.ts'),
    'stable': played('rules/combat/combat.ts'),
    'stat-block': partly('rules/character/state.ts', 'See Monsters.'),
    'surprise': played('rules/combat/actions.ts'),
    'study': played('rules/combat/standard-actions.ts', 'The check of the skill that knows its kind; what it recalls is the Game Master\'s to say.'),
    'swimming': played('rules/movement/walking.ts'),
    'target': played('rules/combat/attacks.ts'),
    'unarmed-strike': played('rules/combat/standard-actions.ts'),
    'unconscious': partly('rules/combat/conditions.ts', 'What it holds leaves its hands but stays in its gear: nothing lies on the ground yet.'),
    'unoccupied-space': played('rules/movement/walking.ts'),
    'utilize': played('rules/combat/actions.ts'),
    'vulnerability': played('rules/combat/combat.ts'),
    'weapon': played('rules/equipment/gear.ts'),
    'weapon-attack': played('rules/combat/attacks.ts'),
  },
  'rules': {
    'the-six-abilities-ability-scores': played('rules/character/state.ts'),
    'the-six-abilities-ability-modifiers': played('rules/character/state.ts'),
    'd20-tests': played('rules/combat/checks.ts'),
    'd20-tests-ability-checks': played('rules/combat/checks.ts'),
    'd20-tests-saving-throws': played('rules/combat/checks.ts'),
    'd20-tests-attack-rolls': played('rules/combat/combat.ts'),
    'd20-tests-advantage-disadvantage': played('rules/combat/checks.ts'),
    'proficiency': played('rules/character/sheet.ts'),
    'proficiency-the-bonus-doesnt-stack': played('rules/character/sheet.ts'),
    'proficiency-skill-proficiencies': played('rules/character/sheet.ts'),
    'proficiency-saving-throw-proficiencies': played('rules/character/sheet.ts'),
    'proficiency-equipment-proficiencies': partly('rules/equipment/gear.ts', 'See Armor Training.'),
    'actions': played('rules/combat/actions.ts'),
    'actions-one-thing-at-a-time': played('rules/combat/actions.ts'),
    'actions-bonus-actions': played('rules/combat/actions.ts'),
    'actions-reactions': played('rules/combat/actions.ts'),
    'exploration-hiding': partly('rules/combat/standard-actions.ts', 'See Hide.'),
    'exploration-vision-and-light': partly('rules/movement/senses.ts',
      'Light, lights carried and burning down, Darkvision, Blindsight and Truesight play; fog and foliage do not yet.'),
    'combat-cover': played(
      'rules/combat/cover.ts',
      'Measured from where an attack or an effect comes, by the share of the target cut off (owner, 2026-11-27).',
    ),
    'exploration-interacting-with-objects': played('rules/combat/actions.ts'),
    'combat-the-order-of-combat': played('rules/combat/actions.ts'),
    'combat-movement-and-position': played('rules/movement/walking.ts'),
    'combat-making-an-attack': partly('rules/combat/attacks.ts', 'Cover is not judged yet; unseen attackers and targets play, by light and senses.'),
    'combat-ranged-attacks': played('rules/combat/attacks.ts'),
    'combat-melee-attacks': played('rules/combat/attacks.ts'),
    'combat-mounted-combat': played(
      'rules/combat/mounted.ts',
      'Mounting and riding are the engine\'s (world/mounts.ts); falling off is rules/combat/mounted.ts\'s save.',
    ),
    'damage-and-healing-hit-points': played('rules/combat/combat.ts'),
    'damage-and-healing-damage-rolls': played('rules/combat/combat.ts'),
    'damage-and-healing-critical-hits': played('rules/combat/combat.ts'),
    'damage-and-healing-saving-throws-and-damage': played(
      'rules/magic/spells/spells.ts',
      'Half damage on a success; an area\'s damage rolled once for all it catches.',
    ),
    'damage-and-healing-damage-types': played('rules/combat/combat.ts'),
    'damage-and-healing-resistance-and-vulnerability': played('rules/combat/combat.ts'),
    'damage-and-healing-immunity': partly('rules/combat/combat.ts', 'See Immunity.'),
    'damage-and-healing-healing': played('rules/combat/combat.ts'),
    'damage-and-healing-dropping-to-0-hit-points': played('rules/combat/combat.ts'),
    'create-your-character': played('rules/character/creation.ts'),
    'create-your-character-step-1-choose-class': played('rules/character/creation.ts'),
    'create-your-character-step-2-character-origin': played('rules/character/creation.ts'),
    'create-your-character-step-3-ability-scores': partly(
      'rules/character/choices.ts',
      'The Standard Array and the Point Cost; random generation is not offered yet.',
    ),
    'create-your-character-step-4-alignment': played('rules/character/creation.ts'),
    'create-your-character-step-5-character-creation-details': played('rules/character/sheet.ts'),
    'coins': partly('rules/character/sheet.ts', 'Gold Pieces only.'),
    'weapons-weapon-proficiency': played('rules/equipment/gear.ts'),
    'weapons-properties': partly('rules/equipment/gear.ts', 'Loading is not played yet.'),
    'weapons-mastery-properties': partly('rules/combat/mastery.ts', 'Cleave is not played yet.'),
    'armor-armor-training': played('rules/equipment/gear.ts', 'See Armor Training.'),
    'armor-one-at-a-time': played('rules/equipment/gear.ts'),
    'gaining-spells-preparing-spells': partly('rules/character/choices.ts', 'Chosen at character creation; changing prepared spells is not built yet.'),
    'casting-spells-spell-level': partly('rules/magic/spells/spells.ts', 'Level 1 slots; casting with a higher slot is not played yet.'),
    'casting-spells-casting-time': partly('rules/magic/spells/spells.ts',
      'Actions, Bonus Actions, and a minute or more as its Action each turn with Concentration; Reactions are not offered yet.'),
    'casting-spells-range': played('rules/magic/spells/spells.ts'),
    'casting-spells-duration': played('rules/magic/spells/spells.ts'),
    'casting-spells-components': partly(
      'rules/magic/spells/spells.ts',
      'A Verbal component gives away one hidden; Somatic and Material components are not judged yet.',
    ),
    'parts-of-a-stat-block-hit-points': played('rules/documents/creatures.ts', 'The number given, or rolled as the world\'s settings say.'),
    'parts-of-a-stat-block-initiative': played('rules/combat/actions.ts', 'Rolled, or the score as the world\'s settings say.'),
    'environmental-effects-slippery-ice': partly('rules/movement/environment.ts',
      'Its save, moving onto it the first time on a turn and starting a turn there; its Difficult Terrain is the tile\'s.'),
    'environmental-effects-extreme-cold': played('rules/movement/environment.ts'),
    'environmental-effects-extreme-heat': partly('rules/movement/environment.ts', 'A Waterskin carried counts as drinkable water: what it holds is not kept.'),
    'environmental-effects-frigid-water': partly('rules/movement/environment.ts', 'Creatures adapted to icy water are not told apart yet.'),
    'environmental-effects-deep-water': played('rules/movement/environment.ts'),
    'environmental-effects-heavy-precipitation': partly(
      'rules/movement/environment.ts',
      'Told as one enters; Lightly Obscured and flames going out are not played yet.',
    ),
    'environmental-effects-strong-wind': partly(
      'rules/movement/environment.ts',
      'Told as one enters; ranged Disadvantage, flames and fliers are not played yet.',
    ),
    'environmental-effects-high-altitude': partly('rules/movement/environment.ts', 'Told as one enters; travel time is not kept yet.'),
    'environmental-effects-thin-ice': partly('rules/movement/environment.ts', 'Told as one enters; weight on the ice is not kept yet.'),
    'travel-pace': played('rules/movement/travel.ts'),
    'travel-pace-good-roads': played('rules/movement/travel.ts'),
    'travel-pace-extended-travel': played('rules/movement/travel.ts'),
    'travel-pace-slower-travelers': played('rules/movement/travel.ts'),
  },
  'class-features': {
    'barbarian-1-unarmored-defense': played('rules/equipment/gear.ts'),
    'monk-1-unarmored-defense': played('rules/equipment/gear.ts'),
    'rogue-1-expertise': played('rules/character/sheet.ts'),
    'rogue-1-thieves-cant': played('rules/character/sheet.ts'),
    'druid-1-druidic': played('rules/character/sheet.ts'),
    'fighter-1-fighting-style': played('rules/equipment/gear.ts'),
    'cleric-1-divine-order': played('rules/character/sheet.ts'),
    'druid-1-primal-order': played('rules/character/sheet.ts'),
    'barbarian-1-rage': played('rules/character/features.ts'),
    'bard-1-bardic-inspiration': partly(
      'rules/character/features.ts',
      'Spent by itself on the next failed D20 Test, not as its holder chooses; it does not run out after an hour.',
    ),
    'fighter-1-second-wind': played('rules/character/features.ts'),
    'monk-1-martial-arts': played('rules/character/features.ts'),
    'paladin-1-lay-on-hands': played('rules/character/features.ts'),
    'ranger-1-favored-enemy': partly(
      'rules/character/features.ts',
      'Hunter\'s Mark\'s damage plays; its Advantage on Perception and Survival to find the one marked, and moving the mark, do not yet.',
    ),
    'rogue-1-sneak-attack': played('rules/character/features.ts'),
    'sorcerer-1-innate-sorcery': played('rules/character/features.ts'),
    'wizard-1-arcane-recovery': partly('rules/character/features.ts', 'The slot comes back by itself as the Short Rest finishes, not by choice.'),
    'warlock-1-eldritch-invocations': partly(
      'rules/character/sheet.ts',
      'Chosen and on the sheet; Eldritch Mind plays, the Pacts\' boons and Armor of Shadows do not yet.',
    ),
    ...Object.fromEntries(['barbarian', 'fighter', 'paladin', 'ranger', 'rogue'].map(each =>
      [`${each}-1-weapon-mastery`, partly('rules/combat/mastery.ts', 'Graze, Nick, Push, Sap, Slow, Topple and Vex play; Cleave does not yet.')])),
    'warlock-1-pact-magic': played('rules/character/rests.ts'),
    ...Object.fromEntries(['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'wizard'].map(each =>
      [`${each}-1-spellcasting`, partly('rules/magic/spells/spells.ts', 'Slots and seven spells; the rest are listed, not played.')])),
  },
  'species-traits': {
    'dwarf-dwarven-toughness': played('rules/character/sheet.ts'),
    'dragonborn-darkvision': played('rules/movement/senses.ts'),
    'dwarf-darkvision': played('rules/movement/senses.ts'),
    'elf-darkvision': played('rules/movement/senses.ts'),
    'gnome-darkvision': played('rules/movement/senses.ts'),
    'orc-darkvision': played('rules/movement/senses.ts'),
    'tiefling-darkvision': played('rules/movement/senses.ts'),
    'dwarf-dwarven-resilience': played('rules/character/species.ts'),
    'elf-fey-ancestry': played('rules/character/species.ts'),
    'gnome-gnomish-cunning': played('rules/character/species.ts'),
    'goliath-giant-ancestry': partly('rules/character/species.ts',
      'Fire\'s Burn, Frost\'s Chill and Hill\'s Tumble play, on each hit while uses last; Cloud\'s Jaunt, Stone\'s Endurance and Storm\'s Thunder do not.'),
    'goliath-powerful-build': partly('rules/character/species.ts', 'Its Advantage to end Grappled plays; carrying capacity is not kept yet.'),
    'halfling-brave': played('rules/character/species.ts'),
    'halfling-halfling-nimbleness': played('rules/movement/walking.ts'),
    'halfling-luck': played('rules/combat/checks.ts'),
    'human-resourceful': partly(
      'rules/character/species.ts',
      'Heroic Inspiration is spent by itself on the next failed D20 Test, not on any die its holder chooses.',
    ),
    'orc-adrenaline-rush': played('rules/character/species.ts'),
    'orc-relentless-endurance': played('rules/combat/combat.ts'),
    'dragonborn-damage-resistance': played('rules/character/sheet.ts'),
    'dragonborn-draconic-ancestry': partly('rules/character/creation.ts', 'Chosen, and gives its Damage Resistance; Breath Weapon is not played yet.'),
    'tiefling-fiendish-legacy': partly('rules/character/sheet.ts', 'Its Resistance; its spells are listed, not castable yet.'),
    'elf-keen-senses': played('rules/character/creation.ts'),
    'human-skillful': played('rules/character/creation.ts'),
    'human-versatile': played('rules/character/creation.ts'),
  },
  'gear': {
    'candle': played('rules/equipment/lights.ts'),
    'torch': partly('rules/equipment/lights.ts', 'Lit, burning and shed; an attack with it is not played yet.'),
    'lamp': played('rules/equipment/lights.ts'),
    'lantern-bullseye': played('rules/equipment/lights.ts'), 'lantern-hooded': played('rules/equipment/lights.ts'),
    'tinderbox': partly('rules/equipment/lights.ts', 'Lighting a light; other fires are not.'),
    'oil': partly('rules/equipment/lights.ts', 'As fuel; thrown or poured, it is not played yet.'),
  },
  'feats': {
    'alert': partly('rules/character/sheet.ts', 'The Initiative bonus; Initiative Swap is not played yet.'),
    'savage-attacker': played('rules/combat/combat.ts'),
    'magic-initiate': partly('rules/character/creation.ts', 'Chosen at creation; its spells are not castable yet.'),
    'skilled': played('rules/character/creation.ts'),
    'two-weapon-fighting': played('rules/equipment/gear.ts'),
  },
  'spells': spellRows(),
  'magic-items': {
    'ring-of-jumping': partly(
      'rules/movement/jumping.ts',
      'Its Jump spell\'s leap plays as the spell does; wearing the ring and attunement wait for magic items.',
    ),
    'boots-of-striding-and-springing': partly('rules/movement/jumping.ts',
      'Its leap plays as the Jump spell\'s does; wearing the boots, attunement and their Speed wait for magic items.'),
  },
}

/** How much of an entry of a kind this game plays: its own row, else its kind's default, else text only. */
export function coverageOf(kind: string, id: string): Coverage {
  return LEDGER[kind]?.[id] ?? KIND_DEFAULT[kind] ?? { status: 'text' }
}

/** Every entry the ledger names, by kind, for its test. */
export const LEDGER_ENTRIES: readonly { kind: string; id: string; coverage: Coverage }[] =
  Object.entries(LEDGER).flatMap(([kind, rows]) => Object.entries(rows).map(([id, coverage]) => ({ kind, id, coverage })))
