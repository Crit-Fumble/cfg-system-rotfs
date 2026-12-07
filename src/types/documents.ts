/**
 * What a dnd5e Actor or Item keeps, as the documents API gives it: anything its members wrote.
 */

/** An object read from a document, any of whose fields may hold anything. */
export type Bag = Record<string, unknown>
