CREATE TABLE `incoming` (
	`id` text PRIMARY KEY NOT NULL,
	`deal` text NOT NULL,
	`source` text NOT NULL,
	`body` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`deal`) REFERENCES `deals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `channel_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `clients_channel_key_unique` ON `clients` (`channel_key`);--> statement-breakpoint
ALTER TABLE `deals` ADD `qualification` text DEFAULT 'Не разобран' NOT NULL;--> statement-breakpoint
ALTER TABLE `deals` ADD `reason` text DEFAULT '' NOT NULL;