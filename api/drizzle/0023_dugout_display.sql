CREATE TABLE "live_displays" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"send_token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "live_displays_code_unique" UNIQUE("code"),
	CONSTRAINT "live_displays_sendTokenHash_unique" UNIQUE("send_token_hash")
);
--> statement-breakpoint
CREATE TABLE "live_matches" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"state" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "live_displays" ADD CONSTRAINT "live_displays_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_matches" ADD CONSTRAINT "live_matches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_matches_user_id_updated_at_index" ON "live_matches" USING btree ("user_id","updated_at" DESC NULLS LAST);