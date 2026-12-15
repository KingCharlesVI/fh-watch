import { hasRole } from "@fh/shared";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { apiOrNull } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { FullMatch } from "@/lib/types";
import { VideoEditor } from "./VideoEditor";

export const metadata = { title: "Match video" };

/** Adding a match's video, and placing its goals, cards and strokes in it. */
export default async function MatchVideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/matches/${id}/video`);
  const data = await apiOrNull<FullMatch>(`/v1/matches/${id}`);
  if (!data) notFound();
  const canEdit = hasRole(user, "admin") || (hasRole(user, "umpire") && data.match.umpires.some((u) => u.userId === user.id));
  if (!canEdit) redirect(`/matches/${id}`);

  return (
    <>
      <PageHeader
        title="Match video"
        description={`${data.match.home.name} v ${data.match.away.name}. A YouTube or Veo link, or a video file, with each goal, card and stroke at its time in the video.`}
        back={{ href: `/matches/${id}`, label: "Back to the match" }}
      />
      <VideoEditor data={data} />
    </>
  );
}
