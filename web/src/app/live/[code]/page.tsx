import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveBoard } from "./LiveBoard";

export const metadata: Metadata = {
  title: "Dugout display",
  robots: { index: false, follow: false },
};

const CODE = /^[2-9A-HJ-NP-Z]{8}$/i;

/**
 * An umpire's dugout display: the clock, the score and the suspensions of the match they're
 * umpiring, as their watch runs them, for a screen by the pitch. The address is theirs and stays
 * the same from match to match (see the phone app's Dugout display, or Appointments here).
 */
export default async function LiveDisplayPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!CODE.test(code)) notFound();
  return <LiveBoard code={code.toUpperCase()} />;
}
