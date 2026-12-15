"use client";

import type { MatchReview } from "@fh/shared";
import { Lock, Star } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveReview } from "@/app/actions/matches";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const RATINGS = ["Hard going", "Some to work on", "Solid", "Good", "Very good"];

/** The umpire's own notes on a match and how it went, out of 5. Only they ever see it. */
export function ReviewCard({ matchId, initial }: { matchId: string; initial: MatchReview | null }) {
  const [rating, setRating] = useState<number | null>(initial?.rating ?? null);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [saved, setSaved] = useState({ rating: initial?.rating ?? null, notes: initial?.notes ?? "" });
  const [pending, startTransition] = useTransition();
  const dirty = rating !== saved.rating || notes.trim() !== saved.notes;

  function save() {
    startTransition(async () => {
      const res = await saveReview(matchId, rating, notes);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSaved({ rating: res.review?.rating ?? null, notes: res.review?.notes ?? "" });
      setNotes(res.review?.notes ?? "");
      toast.success(res.review ? "Review saved." : "Review cleared.");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-4 text-muted-foreground" /> Your review
        </CardTitle>
        <CardDescription>
          How it went and what to work on, for yourself. Only you see it: not your colleague, the clubs or anyone at FH Match Centre.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">How did it go?</legend>
          <div className="flex flex-wrap items-center gap-1">
            {RATINGS.map((label, i) => {
              const value = i + 1;
              const on = rating !== null && value <= rating;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={rating === value}
                  aria-label={`${value} out of 5: ${label}`}
                  title={label}
                  onClick={() => setRating(rating === value ? null : value)}
                  className="rounded-md p-1 hover:bg-muted"
                >
                  <Star className={cn("size-6", on ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} />
                </button>
              );
            })}
            <span className="ml-2 text-sm text-muted-foreground">{rating ? RATINGS[rating - 1] : "Not rated"}</span>
          </div>
        </fieldset>
        <div className="grid gap-2">
          <Label htmlFor="review-notes">Notes</Label>
          <Textarea
            id="review-notes"
            rows={5}
            maxLength={10_000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Decisions to look at again, positioning, how you worked with your colleague…"
          />
        </div>
        <Button onClick={save} disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save review"}
        </Button>
      </CardContent>
    </Card>
  );
}
