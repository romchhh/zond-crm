CREATE TABLE `ui_preferences` (
	`scope` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`rev` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `logs` ADD `recordedBy` text;