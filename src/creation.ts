/**
 * Making a Level 1 character in the 5e system, as its parts, the way Foundry's 5e sheet builds one:
 * a class, a background and a species, each chosen and then asked about, as an item added runs its
 * advancements; then ability scores, and the details. They are walked in "Character Creation"'s own
 * order, class, origin, ability scores, details, and one walk both asks the questions and reads the
 * answers, so each question follows the answers before it: a class's skills, a background's
 * abilities, a species' lineage. A Starting Scene's options (start.ts) narrow the choices. The
 * character's name is the engine's, as an actor's name is Foundry's core's.
 *
 * The walk's result is the character's choices (Choices); sheet.ts works the sheet out of them.
 */
import type { CharacterPart, CreationAnswers, CreationChoice, CreationIssue, CreationQuestion, ScoresAnswer } from '@crit-fumble/core-engine/types/creation'
import type { Options } from '@crit-fumble/core-engine/types/system/info'
import {
  abilityChoices, artisansTools, classSpells, classNamed, EXTRA_CANTRIP_ORDERS, LANGUAGES_CHOSEN, levelOne, languageChoices,
  masterable, masteries, optionsIn, plainChoice, SCORE_METHODS, SCORE_MOST, skillChoices, SPELLBOOK_SPELLS, spellChoice, toolVariants,
} from './choices.ts'
import { ALIGNMENTS, BACKGROUNDS, CLASSES, FEATS, INVOCATIONS, SPECIES } from './compendium.ts'
import { ABILITIES, type Ability, type BackgroundData, type ClassData, type SpeciesData, type StartingEquipment } from './types/sources.ts'

/** An Origin feat a character takes, where from, and the choices it asks for. */
type FeatChoice = { name: string; from: string; list: string | null; cantrips: string[]; spell: string | null; ability: Ability | null; picks: string[] }

/** Everything a character's answers chose, as the sheet is worked out from. */
export type Choices = {
  classData: ClassData
  classSkills: string[]
  classKit: StartingEquipment[number]
  masteries: string[]
  fightingStyle: string | null
  order: string | null
  expertise: string[]
  classLanguages: string[]
  classTools: string[]
  invocations: string[]
  cantrips: string[]
  prepared: string[]
  spellbook: string[]
  background: BackgroundData
  increases: Partial<Record<Ability, number>>
  backgroundKit: StartingEquipment[number]
  backgroundTool: string
  feats: FeatChoice[]
  species: SpeciesData
  size: string
  lineage: { name: string; text: string[]; ability: Ability | null } | null
  speciesSkills: string[]
  languages: string[]
  scores: Record<Ability, number>
  alignment: string
  backstory: string
}

const BACKSTORY_MAX = 2000
const MAGIC_INITIATE_LISTS = ['Cleric', 'Druid', 'Wizard']
const SPELL_ABILITIES: Ability[] = ['Intelligence', 'Wisdom', 'Charisma']

const picked = (answer: unknown): string[] => (Array.isArray(answer) ? answer.filter((each): each is string => typeof each === 'string') : [])

/** The kits a Starting Scene's equipment option leaves: all of them, the gear alone, or the coins alone (the last kit). */
function kitsAllowed(kits: StartingEquipment, rule: string): StartingEquipment {
  if (rule === 'gear') return kits.slice(0, -1)
  if (rule === 'coins') return kits.slice(-1)
  return kits
}
const kitLabel = (kit: StartingEquipment[number]): string =>
  [
    ...kit.items.map(item => `${item.count > 1 ? `${item.count} ` : ''}${item.name}${item.note ? ` (${item.note})` : ''}`),
    ...(kit.gp ? [`${kit.gp} GP`] : []),
  ].join(', ')

/** The walk: the parts asked about for the answers so far, what is wrong or missing, and the choices once nothing is. */
export function walk(options: Options, answers: CreationAnswers): { parts: CharacterPart[]; issues: CreationIssue[]; choices: Choices | null } {
  const parts: CharacterPart[] = []
  const issues: CreationIssue[] = []
  let step: CharacterPart = { id: '', label: '', choose: null, chosen: null, questions: [] }
  const begin = (id: string, label: string, choose: string | null = null): void => {
    step = { id, label, choose, chosen: null, questions: [] }
    parts.push(step)
  }

  /** Asks a pick and reads its answer: the ids chosen that are among the choices, or all of them when there is no other way. */
  function pick(id: string, label: string, min: number, max: number, choices: CreationChoice[], help?: string): string[] {
    const question: CreationQuestion = { kind: 'pick', id, label, min, max, choices, ...(help ? { help } : {}) }
    step.questions.push(question)
    const ids = new Set(choices.map(choice => choice.id))
    let chosen = [...new Set(picked(answers[id]))].filter(each => ids.has(each))
    if (chosen.length === 0 && choices.length === min && min > 0) chosen = choices.map(choice => choice.id)
    if (chosen.length < min || chosen.length > max) {
      const count = min === max ? `${min}` : chosen.length < min ? `at least ${min}` : `at most ${max}`
      issues.push({ question: id, text: `${label}: choose ${count}.` })
    }
    return chosen.slice(0, max)
  }
  const one = (id: string, label: string, choices: CreationChoice[], help?: string): string | null => pick(id, label, 1, 1, choices, help)[0] ?? null

  function text(id: string, label: string, maxLength: number, lines: number, required: boolean, help?: string): string {
    step.questions.push({ kind: 'text', id, label, maxLength, lines, required, ...(help ? { help } : {}) })
    const given = typeof answers[id] === 'string' ? (answers[id] as string).trim().slice(0, maxLength) : ''
    if (required && !given) issues.push({ question: id, text: `${label}: fill it in.` })
    return given
  }

  // The class.
  begin('class', 'Class', 'class')
  const className = one('class', 'Class', CLASSES.map(each =>
    plainChoice(each.name, `d${each.hitDie} Hit Points, ${each.primaryAbility}`, each.text.slice(0, 2))))
  const classData = className ? (classNamed(className) ?? null) : null
  step.chosen = classData?.name ?? null
  let classSkills: string[] = []
  let classKit: StartingEquipment[number] | null = null
  const classPart = {
    masteries: [] as string[], fightingStyle: null as string | null, order: null as string | null, expertiseCount: 0, classLanguages: [] as string[],
    classTools: [] as string[], invocations: [] as string[], cantrips: [] as string[], prepared: [] as string[], spellbook: [] as string[],
  }
  if (classData) {
    classSkills = pick('class-skills', 'Skill proficiencies', classData.skills.choose, classData.skills.choose, skillChoices(classData.skills.from))
    const kits = kitsAllowed(classData.equipment, String(options['equipment'] ?? 'choice'))
    const kit = one('class-kit', 'Starting equipment', kits.map(each => plainChoice(each.label, kitLabel(each))))
    classKit = kits.find(each => each.label === kit) ?? null
    if (/Choose 3 Musical Instruments/.test(classData.tools ?? '')) {
      classPart.classTools = pick('class-tools', 'Musical instruments', 3, 3, toolVariants('Musical Instrument').map(name => plainChoice(name)))
    } else if (/Artisan’s Tools or Musical Instrument/.test(classData.tools ?? '')) {
      const offered = [...artisansTools(), ...toolVariants('Musical Instrument')]
      classPart.classTools = pick('class-tools', 'Tool proficiency', 1, 1, offered.map(name => plainChoice(name)))
    } else if (classData.tools) classPart.classTools = [classData.tools.replace(/\s*\(see.*$/, '')]
    const mastered = masteries(classData)
    if (mastered) {
      const weapons = masterable(classData).map(weapon => plainChoice(weapon.name, `${weapon.mastery}`))
      classPart.masteries = pick('masteries', 'Weapon Mastery', mastered, mastered, weapons)
    }
    const first = classData.features.filter(each => each.level === 1)
    if (first.some(each => each.name === 'Fighting Style')) {
      const styles = FEATS.filter(each => each.category === 'Fighting Style').map(each => plainChoice(each.name, undefined, each.text))
      classPart.fightingStyle = one('fighting-style', 'Fighting Style', styles)
    }
    for (const order of first.filter(each => /Order$/.test(each.name))) {
      classPart.order = one('order', order.name, optionsIn(order.text).map(each => plainChoice(each.name, undefined, each.text)))
    }
    if (first.some(each => each.name === 'Expertise')) classPart.expertiseCount = 2
    if (first.some(each => each.name === 'Thieves’ Cant')) {
      const others = languageChoices(true).filter(each => each.id !== 'Thieves’ Cant')
      classPart.classLanguages = ['Thieves’ Cant', ...pick('class-language', 'Thieves’ Cant: one other language', 1, 1, others)]
    }
    if (first.some(each => each.name === 'Druidic')) classPart.classLanguages = ['Druidic']
    const invocationCount = levelOne(classData, 'Eldritch Invocations')
    if (invocationCount) {
      classPart.invocations = pick('invocations', 'Eldritch Invocations', invocationCount, invocationCount,
        INVOCATIONS.filter(each => each.level <= 1).map(each => plainChoice(each.name, each.prerequisite ?? undefined, each.text)))
    }
    const cantrips = levelOne(classData, 'Cantrips') + (classPart.order && EXTRA_CANTRIP_ORDERS.includes(classPart.order) ? 1 : 0)
    if (cantrips) classPart.cantrips = pick('cantrips', 'Cantrips', cantrips, cantrips, classSpells(classData.name, 0).map(spellChoice))
    const prepared = levelOne(classData, 'Prepared Spells')
    if (classData.name === 'Wizard') {
      classPart.spellbook = pick(
        'spellbook', 'Spellbook', SPELLBOOK_SPELLS, SPELLBOOK_SPELLS, classSpells('Wizard', 1).map(spellChoice),
        'Six level 1 Wizard spells in your spellbook.',
      )
      const fromBook = classSpells('Wizard', 1).filter(spell => classPart.spellbook.includes(spell.name)).map(spellChoice)
      classPart.prepared = pick('prepared', 'Prepared spells', prepared, prepared, fromBook, 'Prepared from your spellbook.')
    } else if (prepared) classPart.prepared = pick('prepared', 'Prepared spells', prepared, prepared, classSpells(classData.name, 1).map(spellChoice))
  }

  // The origin: the background, with the languages, then the species.
  begin('background', 'Background', 'background')
  const backgroundName = one('background', 'Background', BACKGROUNDS.map(each =>
    plainChoice(each.name, `${each.abilities.join(', ')}; ${each.feat.name}${each.feat.option ? ` (${each.feat.option})` : ''}`, each.text)))
  const background = BACKGROUNDS.find(each => each.name === backgroundName) ?? null
  step.chosen = background?.name ?? null
  const increases: Partial<Record<Ability, number>> = {}
  let backgroundKit: StartingEquipment[number] | null = null
  let backgroundTool = ''
  const feats: FeatChoice[] = []

  /** An Origin feat's own choices: Magic Initiate's spell list, cantrips, spell and ability, or Skilled's three proficiencies. */
  function featChoices(name: string, from: string, prefix: string, list: string | null): void {
    if (name === 'Magic Initiate') {
      const spellList = list ?? one(`${prefix}-list`, 'Magic Initiate: spell list', MAGIC_INITIATE_LISTS.map(each => plainChoice(each)))
      const taken = feats.filter(each => each.name === 'Magic Initiate').map(each => each.list)
      if (spellList && taken.includes(spellList)) issues.push({ question: `${prefix}-list`, text: 'Magic Initiate: each time, a different spell list.' })
      const cantrips = spellList ? pick(`${prefix}-cantrips`, `Magic Initiate: ${spellList} cantrips`, 2, 2, classSpells(spellList, 0).map(spellChoice)) : []
      const spell = spellList ? one(`${prefix}-spell`, `Magic Initiate: ${spellList} level 1 spell`, classSpells(spellList, 1).map(spellChoice)) : null
      const ability = one(`${prefix}-ability`, 'Magic Initiate: spellcasting ability', abilityChoices(SPELL_ABILITIES)) as Ability | null
      feats.push({ name, from, list: spellList, cantrips, spell, ability, picks: [] })
    } else if (name === 'Skilled') {
      const tools = [...artisansTools(), ...toolVariants('Musical Instrument'), 'Thieves’ Tools', 'Herbalism Kit']
      const offered = [...skillChoices(), ...tools.map(each => plainChoice(each, 'Tool'))]
      const picks = pick(`${prefix}-picks`, 'Skilled: three skills or tools', 3, 3, offered)
      feats.push({ name, from, list: null, cantrips: [], spell: null, ability: null, picks })
    } else feats.push({ name, from, list: null, cantrips: [], spell: null, ability: null, picks: [] })
  }

  if (background) {
    const way = one('increase', 'Ability score increases', [
      plainChoice('two-one', `+2 to one of ${background.abilities.join(', ')} and +1 to another`),
      plainChoice('one-each', `+1 to each of ${background.abilities.join(', ')}`),
    ])
    if (way === 'one-each') for (const ability of background.abilities) increases[ability] = 1
    if (way === 'two-one') {
      const two = one('increase-two', '+2 to', abilityChoices(background.abilities)) as Ability | null
      const plusOne = one('increase-one', '+1 to', abilityChoices(background.abilities.filter(each => each !== two))) as Ability | null
      if (two) increases[two] = 2
      if (plusOne) increases[plusOne] = 1
    }
    const kits = kitsAllowed(background.equipment, String(options['equipment'] ?? 'choice'))
    const kit = one('background-kit', 'Background equipment', kits.map(each => plainChoice(each.label, kitLabel(each))))
    backgroundKit = kits.find(each => each.label === kit) ?? null
    backgroundTool = background.tool.choose
      ? (one('background-tool', `${background.tool.name}`, toolVariants(background.tool.name).map(each => plainChoice(each))) ?? '')
      : background.tool.name
    featChoices(background.feat.name, background.name, 'background-feat', background.feat.option)
  }
  const languages = pick('languages', 'Languages', LANGUAGES_CHOSEN, LANGUAGES_CHOSEN, languageChoices(), 'You know Common, and two more.')

  begin('species', 'Species', 'species')
  const speciesName = one('species', 'Species', SPECIES.map(each =>
    plainChoice(each.name, `${each.sizes.map(size => size.size).join(' or ')}, Speed ${each.speed} ft.`, each.text)))
  const species = SPECIES.find(each => each.name === speciesName) ?? null
  step.chosen = species?.name ?? null
  let size = ''
  let lineage: Choices['lineage'] = null
  let speciesSkills: string[] = []
  if (species) {
    size = species.sizes.length > 1
      ? (one('size', 'Size', species.sizes.map(each => plainChoice(each.size, each.height))) ?? '')
      : (species.sizes[0]?.size ?? '')
    for (const trait of species.traits) {
      const table = species.tables.find(each => trait.text.some(paragraph => paragraph.includes(`${each.title} table`)))
      const inText = optionsIn(trait.text)
      if (table && /Ancest/.test(table.title)) {
        // Draconic Ancestors: a dragon and its damage type, two to a row.
        const dragons = table.rows.flatMap(row => [[row[0], row[1]], [row[2], row[3]]])
          .filter(([dragon]) => dragon).map(([dragon, type]) => plainChoice(dragon!, type))
        const chosen = one('lineage', trait.name, dragons)
        if (chosen) lineage = { name: chosen, text: [`${chosen}: ${dragons.find(each => each.id === chosen)?.note ?? ''}`], ability: null }
      } else if (table) {
        const chosen = one('lineage', trait.name, table.rows.map(row => plainChoice(row[0]!, undefined, [row[1]!])))
        const ability = one('lineage-ability', `${trait.name}: spellcasting ability`, abilityChoices(SPELL_ABILITIES)) as Ability | null
        if (chosen) lineage = { name: chosen, text: [table.rows.find(row => row[0] === chosen)?.[1] ?? ''], ability }
      } else if (inText.length > 1) {
        const chosen = one('lineage', trait.name, inText.map(each => plainChoice(each.name, undefined, each.text)))
        const asks = trait.text.some(paragraph => /Intelligence, Wisdom, or Charisma is your spellcasting ability/.test(paragraph))
        const ability = asks ? (one('lineage-ability', `${trait.name}: spellcasting ability`, abilityChoices(SPELL_ABILITIES)) as Ability | null) : null
        if (chosen) lineage = { name: chosen, text: inText.find(each => each.name === chosen)?.text ?? [], ability }
      }
      const skillsNamed = /proficiency in the (.+?) skill/.exec(trait.text.join(' '))?.[1]
      if (skillsNamed) speciesSkills = [...speciesSkills, ...pick(`trait-${trait.name}`, trait.name, 1, 1, skillChoices(skillsNamed.split(/, or |, | or /)))]
      if (/proficiency in one skill of your choice/.test(trait.text.join(' '))) {
        speciesSkills = [...speciesSkills, ...pick(`trait-${trait.name}`, trait.name, 1, 1, skillChoices())]
      }
      if (/Origin feat of your choice/.test(trait.text.join(' '))) {
        const origins = FEATS.filter(each => each.category === 'Origin').map(each => plainChoice(each.name, undefined, each.text))
        const feat = one(`trait-${trait.name}`, `${trait.name}: an Origin feat`, origins)
        if (feat) featChoices(feat, species.name, 'species-feat', null)
      }
    }
  }
  // The class's Expertise is asked with the class, once every skill the character has is known.
  let expertise: string[] = []
  if (classPart.expertiseCount) {
    step = parts[0]!
    const known = [...new Set([...classSkills, ...(background?.skills ?? []), ...speciesSkills])]
    expertise = pick('expertise', 'Expertise', classPart.expertiseCount, classPart.expertiseCount, skillChoices(known), 'Two of your skill proficiencies.')
    step = parts.at(-1)!
  }

  // The ability scores.
  begin('abilities', 'Ability Scores')
  const named = Array.isArray(options['scores']) ? options['scores'] : Object.keys(SCORE_METHODS)
  const allowed = named.map(id => SCORE_METHODS[id]).filter(each => each !== undefined)
  step.questions.push({
    kind: 'scores', id: 'scores', label: 'Ability scores', abilities: [...ABILITIES], methods: allowed, help: 'Your background\'s increases are added after.',
  })
  const scores = readScores(answers['scores'], allowed.map(each => each.id), issues)
  if (scores) step.chosen = ABILITIES.map(ability => `${ability.slice(0, 3)} ${scores[ability]}`).join(', ')

  // The details.
  begin('details', 'Details')
  const alignment = one('alignment', 'Alignment', ALIGNMENTS.map(each => plainChoice(each.name, each.abbreviation, each.text)))
  const backstory = text('backstory', 'Backstory', BACKSTORY_MAX, 6, false, 'Where your character comes from, and what brought them here.')
  step.chosen = alignment

  if (scores) {
    for (const ability of ABILITIES) {
      if (scores[ability] + (increases[ability] ?? 0) > SCORE_MOST) issues.push({ question: 'increase', text: `${ability} would pass ${SCORE_MOST}.` })
    }
  }
  if (issues.length || !classData || !classKit || !background || !backgroundKit || !species || !scores || !alignment) return { parts, issues, choices: null }
  return {
    parts, issues,
    choices: {
      classData, classSkills, classKit, masteries: classPart.masteries, fightingStyle: classPart.fightingStyle, order: classPart.order, expertise,
      classLanguages: classPart.classLanguages, classTools: classPart.classTools, invocations: classPart.invocations, cantrips: classPart.cantrips,
      prepared: classPart.prepared, spellbook: classPart.spellbook, background, increases, backgroundKit, backgroundTool, feats, species, size,
      lineage, speciesSkills, languages, scores, alignment, backstory,
    },
  }
}

/** Ability scores as answered, checked against their method: each value of a set placed once, or the points spent within the budget. */
function readScores(answer: unknown, methods: string[], issues: CreationIssue[]): Record<Ability, number> | null {
  const given = answer as Partial<ScoresAnswer> | undefined
  const method = given?.method ? SCORE_METHODS[given.method] : undefined
  if (!method || !methods.includes(method.id) || typeof given?.scores !== 'object' || given.scores === null) {
    issues.push({ question: 'scores', text: 'Ability scores: choose a method and set every score.' })
    return null
  }
  const scores = Object.fromEntries(ABILITIES.map(ability => [ability, Number(given.scores![ability])])) as Record<Ability, number>
  const values = ABILITIES.map(ability => scores[ability])
  if (values.some(value => !Number.isInteger(value) || value < method.min || value > method.max)) {
    issues.push({ question: 'scores', text: `Ability scores: each between ${method.min} and ${method.max}.` })
    return null
  }
  if (method.values && [...values].sort((a, b) => b - a).join() !== [...method.values].sort((a, b) => b - a).join()) {
    issues.push({ question: 'scores', text: `Ability scores: place ${method.values.join(', ')}, each once.` })
    return null
  }
  if (method.budget !== null && method.costs) {
    const spent = values.reduce((sum, value) => sum + (method.costs![String(value)] ?? Infinity), 0)
    if (spent > method.budget) {
      issues.push({ question: 'scores', text: `Ability scores: ${spent} points spent of ${method.budget}.` })
      return null
    }
  }
  return scores
}

