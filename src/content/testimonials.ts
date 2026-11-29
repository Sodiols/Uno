export interface Testimonial {
  quote: string;
  /** As the player asked to be credited, e.g. "Maya" or "Maya, Lisbon". */
  name: string;
  /** ISO date the quote was given. */
  date: string;
}

/**
 * Real quotes only, from players who ticked "you may quote me" on the contact form
 * (the emailed message shows "may_quote: yes"). Never invent or paraphrase into praise.
 * The home page shows this section only when the list is not empty.
 */
export const TESTIMONIALS: Testimonial[] = [];
