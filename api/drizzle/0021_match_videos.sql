CREATE TABLE "match_videos" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"period_starts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"moments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_videos" ADD CONSTRAINT "match_videos_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_videos" ADD CONSTRAINT "match_videos_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;