/** A Human Soldier Fighter, Point Cost: every answer its making asks for, and the two look answers a game adds. */
export const FIGHTER_ANSWERS = {
  'class': ['Fighter'], 'class-skills': ['Perception', 'Survival'], 'class-kit': ['A'], 'masteries': ['Greatsword', 'Flail', 'Javelin'],
  'fighting-style': ['Defense'], 'background': ['Soldier'], 'increase': ['two-one'], 'increase-two': ['Strength'], 'increase-one': ['Constitution'],
  'background-kit': ['A'], 'background-tool': ['Dice'], 'species': ['Human'], 'size': ['Medium'], 'trait-Skillful': ['Insight'],
  'trait-Versatile': ['Alert'], 'languages': ['Dwarvish', 'Giant'], 'alignment': ['Lawful Good'],
  'scores': { method: 'point-cost', scores: { Strength: 15, Dexterity: 14, Constitution: 13, Intelligence: 8, Wisdom: 12, Charisma: 10 } },
  'look-body': ['characterLargeFemale'], 'look-skin': ['fantasyFemaleA'],
}
