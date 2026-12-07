/**
 * How creatures move, jump and travel.
 */

export type Size = 'Tiny' | 'Small' | 'Medium' | 'Large' | 'Huge' | 'Gargantuan'

export type Movement = 'walking' | 'climbing' | 'swimming' | 'crawling'

/** Another creature, as one moving around it sees it. */
export type Other = { size: Size; ally: boolean; incapacitated: boolean }

export type Pace = 'slow' | 'normal' | 'fast'

export type PaceCheck = 'Perception' | 'Survival' | 'Stealth'

export type TravelTerrain = 'Arctic' | 'Coastal' | 'Desert' | 'Forest' | 'Grassland' | 'Hill' | 'Mountain' | 'Swamp' | 'Underdark' | 'Urban'

/** A stat block's jumping traits and Bonus Actions, as their words give them. */
export type Jumping = {
  /** Standing Leap: its Long Jump and High Jump, with or without a running start. */
  standing?: { long: number; high: number }
  /** Running Leap: its Long Jump with a running start. */
  running?: number
  /** Leap, a Bonus Action: it jumps up to `feet` by spending `cost` feet of movement. */
  leap?: { feet: number; cost: number }
  /** Jumper: its jump distance by its Dexterity rather than its Strength. */
  byDexterity?: true
}
