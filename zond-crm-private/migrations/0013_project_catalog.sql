CREATE TABLE `project_files` (
	`id` text PRIMARY KEY NOT NULL,
	`project` text NOT NULL,
	`objectKey` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`created` text NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `project_files_project` ON `project_files` (`project`);--> statement-breakpoint
ALTER TABLE `clients` ADD `projectContact` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `logs` ADD `touchedAt` text;--> statement-breakpoint
ALTER TABLE `people` ADD `createProjects` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `card` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `createdBy` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `touchedAt` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `touchedAt` text;