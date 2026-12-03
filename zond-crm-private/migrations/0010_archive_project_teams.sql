ALTER TABLE `projects` ADD `assignees` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `assignees` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE VIEW `task_crew` AS 
  SELECT id AS task, person FROM main.tasks WHERE person IS NOT NULL
  UNION SELECT t.id, member.value FROM main.tasks t, json_each(t.assignees) member
;--> statement-breakpoint
CREATE VIEW `work_project_members` AS 
  SELECT p.id AS project, member.value AS person FROM main.projects p, json_each(p.assignees) member
  UNION SELECT t.project, c.person FROM main.tasks t JOIN main.task_crew c ON c.task=t.id
  UNION SELECT t.project, l.person FROM main.logs l JOIN main.tasks t ON t.id=l.task
;
--> statement-breakpoint
UPDATE tasks SET assignees=json_array(person) WHERE person IS NOT NULL;
--> statement-breakpoint
INSERT INTO projects(id,created,name,client,deal,color)
SELECT lower(hex(randomblob(16))), date('now'), d.name, d.client, d.id, 0 FROM deals d
WHERE d.stage='В работе' AND NOT EXISTS
(SELECT 1 FROM projects p WHERE p.deal=d.id AND p.client=d.client);
