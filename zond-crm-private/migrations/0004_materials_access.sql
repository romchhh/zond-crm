CREATE TABLE `client_files` (
	`objectKey` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`client` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`created` text NOT NULL,
	FOREIGN KEY (`client`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `projectUrl` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `people` ADD `superAdmin` integer DEFAULT 0 NOT NULL;