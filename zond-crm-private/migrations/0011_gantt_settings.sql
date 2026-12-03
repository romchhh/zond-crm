CREATE TABLE `intake_channels` (
	`source` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`account` text DEFAULT '' NOT NULL,
	`relay` text DEFAULT '' NOT NULL,
	`rev` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `intake_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`digest` text NOT NULL,
	`created` text NOT NULL,
	`used` text,
	`revoked` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `intake_keys_digest_unique` ON `intake_keys` (`digest`);--> statement-breakpoint
ALTER TABLE `projects` ADD `ganttHidden` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `slot` integer;