/**
 * The umpire's own review of a match: a rating out of 5 and notes. Kept on the phone first, so it
 * can be written at a ground with no signal, and sent to the server (beta, signed in) once the
 * match is there, where only they can read it. The latest change wins.
 */
export interface LocalReview {
  /** 1 to 5, or null if not rated. */
  rating: number | null;
  notes: string;
  updatedAt: string;
  /** The server has it as it is here. */
  synced: boolean;
}

export const REVIEW_NOTES_MAX = 10_000;

/** The rating's words, from 1 to 5. */
export const RATING_LABELS = ["Hard going", "Some to work on", "Solid", "Good", "Very good"] as const;

export const isEmptyReview = (r: Pick<LocalReview, "rating" | "notes"> | null | undefined) => !r || (r.rating === null && !r.notes.trim());
