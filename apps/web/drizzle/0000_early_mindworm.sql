CREATE TABLE "claims" (
	"id" serial PRIMARY KEY NOT NULL,
	"public_id" text NOT NULL,
	"network" text NOT NULL,
	"program_id" text NOT NULL,
	"pda_address" text NOT NULL,
	"bearer_pubkey" text NOT NULL,
	"creator_address" text NOT NULL,
	"asset_mint" text NOT NULL,
	"amount_raw" bigint NOT NULL,
	"token_decimals" integer NOT NULL,
	"created_at_chain" bigint NOT NULL,
	"expires_at_chain" bigint NOT NULL,
	"status" text NOT NULL,
	"creation_signature" text NOT NULL,
	"claim_signature" text,
	"refund_signature" text,
	"indexed_slot" bigint DEFAULT 0 NOT NULL,
	"last_verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "indexer_cursors" (
	"network" text NOT NULL,
	"program_id" text NOT NULL,
	"last_processed_slot" bigint DEFAULT 0 NOT NULL,
	"last_signature" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "indexer_cursors_network_program_id_pk" PRIMARY KEY("network","program_id")
);
--> statement-breakpoint
CREATE TABLE "supported_tokens" (
	"network" text NOT NULL,
	"mint" text NOT NULL,
	"symbol" text NOT NULL,
	"name" text NOT NULL,
	"decimals" integer NOT NULL,
	"logo_uri" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"token_program" text NOT NULL,
	CONSTRAINT "supported_tokens_network_mint_pk" PRIMARY KEY("network","mint")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "claims_bearer_unique" ON "claims" USING btree ("network","bearer_pubkey");--> statement-breakpoint
CREATE UNIQUE INDEX "claims_pda_unique" ON "claims" USING btree ("network","pda_address");--> statement-breakpoint
CREATE UNIQUE INDEX "claims_creation_sig_unique" ON "claims" USING btree ("creation_signature");--> statement-breakpoint
CREATE INDEX "claims_creator_idx" ON "claims" USING btree ("network","creator_address");--> statement-breakpoint
CREATE INDEX "claims_status_idx" ON "claims" USING btree ("status");