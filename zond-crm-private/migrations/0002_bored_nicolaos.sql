ALTER TABLE `logs` ADD `startHour` integer;--> statement-breakpoint
ALTER TABLE `logs` ADD `entryType` text DEFAULT 'actual' NOT NULL;--> statement-breakpoint
ALTER TABLE `people` ADD `tabs` text;