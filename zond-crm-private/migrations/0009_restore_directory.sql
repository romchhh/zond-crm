CREATE TABLE `legacy_directory_clients` (
	`id` text PRIMARY KEY NOT NULL,
	FOREIGN KEY (`id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE VIEW `directory_clients` AS 
  SELECT id FROM legacy_directory_clients
  UNION
  SELECT client AS id FROM deals WHERE converted = 1
;
--> statement-breakpoint
INSERT INTO legacy_directory_clients(id)
SELECT c.id FROM clients c
WHERE NOT EXISTS (SELECT 1 FROM deals d WHERE d.client = c.id AND d.created <= c.created)
   OR EXISTS (SELECT 1 FROM deals d WHERE d.client = c.id AND json_extract(d.history, '$[0].at') = '');
