CREATE TABLE "ghost_inboxes" (
	"id" text PRIMARY KEY NOT NULL,
	"normalized_handle" text NOT NULL,
	"display_handle" text NOT NULL,
	"owner_wallet" text NOT NULL,
	"network" text NOT NULL,
	"public_encryption_key" text NOT NULL,
	"key_version" integer NOT NULL,
	"registration_signature" text NOT NULL,
	"registration_message_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "ghost_inboxes_key_version_positive" CHECK ("ghost_inboxes"."key_version" > 0),
	CONSTRAINT "ghost_inboxes_public_key_length" CHECK (length("ghost_inboxes"."public_encryption_key") between 42 and 44),
	CONSTRAINT "ghost_inboxes_handle_shape" CHECK ("ghost_inboxes"."normalized_handle" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length("ghost_inboxes"."normalized_handle") between 3 and 24)
);
--> statement-breakpoint
CREATE TABLE "inbox_announcements" (
	"id" text PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"network" text NOT NULL,
	"program_id" text NOT NULL,
	"claim_pda" text NOT NULL,
	"creation_signature" text NOT NULL,
	"ephemeral_public_key" text NOT NULL,
	"view_tag" text NOT NULL,
	"nonce" text NOT NULL,
	"ciphertext" text NOT NULL,
	"key_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_slot" bigint NOT NULL,
	CONSTRAINT "inbox_announcements_version_v1" CHECK ("inbox_announcements"."version" = 1),
	CONSTRAINT "inbox_announcements_key_version_positive" CHECK ("inbox_announcements"."key_version" > 0),
	CONSTRAINT "inbox_announcements_ephemeral_key_length" CHECK (length("inbox_announcements"."ephemeral_public_key") = 43),
	CONSTRAINT "inbox_announcements_view_tag_length" CHECK (length("inbox_announcements"."view_tag") = 11),
	CONSTRAINT "inbox_announcements_nonce_length" CHECK (length("inbox_announcements"."nonce") = 32),
	CONSTRAINT "inbox_announcements_ciphertext_length" CHECK (length("inbox_announcements"."ciphertext") between 22 and 24000)
);
--> statement-breakpoint
CREATE TABLE "inbox_registration_nonces" (
	"nonce_hash" text PRIMARY KEY NOT NULL,
	"owner_wallet" text NOT NULL,
	"network" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "inbox_registration_nonces_window" CHECK ("inbox_registration_nonces"."expires_at" > "inbox_registration_nonces"."issued_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ghost_inboxes_handle_unique" ON "ghost_inboxes" USING btree ("network","normalized_handle");--> statement-breakpoint
CREATE UNIQUE INDEX "ghost_inboxes_active_public_key_unique" ON "ghost_inboxes" USING btree ("network","public_encryption_key") WHERE "ghost_inboxes"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "ghost_inboxes_owner_idx" ON "ghost_inboxes" USING btree ("network","owner_wallet");--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_announcements_creation_sig_unique" ON "inbox_announcements" USING btree ("network","creation_signature");--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_announcements_claim_pda_unique" ON "inbox_announcements" USING btree ("network","claim_pda");--> statement-breakpoint
CREATE INDEX "inbox_announcements_feed_idx" ON "inbox_announcements" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "inbox_registration_nonces_owner_idx" ON "inbox_registration_nonces" USING btree ("network","owner_wallet");