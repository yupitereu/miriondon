CREATE TABLE "app"."asset_ownership_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"previous_owner_id" uuid NOT NULL,
	"new_owner_id" uuid NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_ownership_events_invitation_asset_unique" UNIQUE("ledger_id","invitation_id","asset_id"),
	CONSTRAINT "asset_ownership_events_distinct_owner_check" CHECK ("app"."asset_ownership_events"."previous_owner_id" <> "app"."asset_ownership_events"."new_owner_id")
);
--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_asset_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_previous_owner_fk" FOREIGN KEY ("ledger_id","previous_owner_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_new_owner_fk" FOREIGN KEY ("ledger_id","new_owner_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_actor_fk" FOREIGN KEY ("ledger_id","actor_member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_ownership_events" ADD CONSTRAINT "asset_ownership_events_invitation_fk" FOREIGN KEY ("ledger_id","invitation_id") REFERENCES "app"."invitations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "asset_ownership_events_asset_idx" ON "app"."asset_ownership_events" USING btree ("ledger_id","asset_id","created_at");--> statement-breakpoint
CREATE INDEX "asset_ownership_events_previous_owner_idx" ON "app"."asset_ownership_events" USING btree ("ledger_id","previous_owner_id");--> statement-breakpoint
CREATE INDEX "asset_ownership_events_new_owner_idx" ON "app"."asset_ownership_events" USING btree ("ledger_id","new_owner_id");--> statement-breakpoint
CREATE INDEX "asset_ownership_events_actor_idx" ON "app"."asset_ownership_events" USING btree ("ledger_id","actor_member_id");