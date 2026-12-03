ALTER TABLE `deals` ADD `converted` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `deals` ADD `history` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
UPDATE deals SET stage='В работе', converted=1 WHERE stage IN ('Выиграна','В работе');--> statement-breakpoint
UPDATE deals SET history=json_array(json_object('at','','by','','changes',json_object('stage',stage,'contract',contract)));
