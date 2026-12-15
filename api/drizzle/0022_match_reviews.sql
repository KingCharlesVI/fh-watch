CREATE TABLE "match_reviews" (
	"match_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"rating" integer,
	"notes" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_reviews_match_id_user_id_pk" PRIMARY KEY("match_id","user_id"),
	CONSTRAINT "match_reviews_rating" CHECK ("match_reviews"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "match_reviews" ADD CONSTRAINT "match_reviews_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_reviews" ADD CONSTRAINT "match_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_reviews_user_id_index" ON "match_reviews" USING btree ("user_id");