import { hasRole } from "@fh/shared";
import { EyeOff, Link2, Pencil, TriangleAlert, Video } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteMatch, publishMatch, unpublishMatch } from "@/app/actions/matches";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { StatusBadges } from "@/components/MatchList";
import { MatchHistory } from "@/components/MatchHistory";
import { MatchView } from "@/components/MatchView";
import { PageHeader } from "@/components/PageHeader";
import { ReviewCard } from "@/components/ReviewCard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, api, apiOrNull } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { FullMatch, Items, MatchHistoryEntry, MatchReview } from "@/lib/types";

export const metadata = { title: "Manage match" };

/** The signed-in view of a match, drafts included, with the umpire's controls. */
export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/matches/${id}`);
  const data = await apiOrNull<FullMatch>(`/v1/matches/${id}`);
  if (!data) notFound();
  const { match: m } = data;

  const isAdmin = hasRole(user, "admin");
  const canEdit = isAdmin || (hasRole(user, "umpire") && m.umpires.some((u) => u.userId === user.id));
  const history = await api<Items<MatchHistoryEntry>>(`/v1/matches/${id}/history`).catch((err) => {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  });
  const unlinked = m.home.teamId === null || m.away.teamId === null;
  // Only the match's own umpires keep a review of it.
  const umpiredIt = m.umpires.some((u) => u.userId === user.id);
  const review = umpiredIt ? (await api<{ review: MatchReview | null }>(`/v1/matches/${id}/review`)).review : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${m.home.name} v ${m.away.name}`}
        back={{ href: "/dashboard", label: "Dashboard" }}
        description={
          <span className="flex flex-wrap gap-1.5">
            <StatusBadges match={m} />
          </span>
        }
        actions={
          <>
            {canEdit && (
              <>
                <Button asChild>
                  <Link href={`/matches/${id}/edit`}>
                    <Pencil /> Edit match
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href={`/matches/${id}/video`}>
                    <Video /> {data.video ? "Video" : "Add video"}
                  </Link>
                </Button>
                {m.status === "draft" ? (
                  <ActionForm action={publishMatch} submitLabel="Publish" variant="outline" inline>
                    <input type="hidden" name="id" value={id} />
                  </ActionForm>
                ) : (
                  <ActionForm
                    action={unpublishMatch}
                    submitLabel="Unpublish"
                    variant="outline"
                    inline
                    confirm={{ title: "Unpublish this match?", description: "The share link will show nothing until you publish it again." }}
                  >
                    <input type="hidden" name="id" value={id} />
                  </ActionForm>
                )}
              </>
            )}
            {isAdmin && (
              <ActionForm
                action={deleteMatch}
                submitLabel="Delete"
                variant="destructive"
                inline
                confirm={{ title: "Delete this match?", description: "It disappears straight away and is erased for good after 30 days." }}
              >
                <input type="hidden" name="id" value={id} />
              </ActionForm>
            )}
          </>
        }
      />

      {m.status === "draft" && (
        <Alert>
          <EyeOff />
          <AlertTitle>This match is a draft</AlertTitle>
          <AlertDescription>Only its umpires can see it. Publish it when it&apos;s ready, and it gets a share link.</AlertDescription>
        </Alert>
      )}
      {canEdit && unlinked && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <TriangleAlert />
          <AlertTitle>{m.home.teamId === null && m.away.teamId === null ? "Neither team is linked" : "One team isn't linked"}</AlertTitle>
          <AlertDescription className="text-current/90">
            <p>
              Until both teams are linked to clubs, this match won&apos;t appear on club pages. <Link href={`/matches/${id}/edit`}>Link the teams</Link>.
            </p>
          </AlertDescription>
        </Alert>
      )}
      {m.status === "published" && m.shareUrl && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <Link2 className="size-4 shrink-0 text-muted-foreground" />
              <Link href={`/m/${m.shareCode}`} className="truncate">
                {m.shareUrl}
              </Link>
            </span>
            <CopyButton value={m.shareUrl} />
          </CardContent>
        </Card>
      )}

      <MatchView data={data} downloadBase={`/matches/${id}/export`} />

      {umpiredIt && <ReviewCard matchId={id} initial={review} />}

      {history && <MatchHistory items={history.items} />}
    </div>
  );
}
