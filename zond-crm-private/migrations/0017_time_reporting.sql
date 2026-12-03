CREATE TABLE `task_work_events` (
	`task` text NOT NULL,
	`revision` integer NOT NULL,
	`day` text NOT NULL,
	`open` integer NOT NULL,
	PRIMARY KEY(`task`, `revision`),
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE VIEW `current_time_logs` AS SELECT l.* FROM main.logs l JOIN main.tasks t ON t.id=l.task WHERE t.removed=0;
--> statement-breakpoint
INSERT INTO task_work_events(task,revision,day,open)
SELECT id,0,created,1 FROM tasks WHERE removed=0 AND id NOT LIKE '~%';
--> statement-breakpoint
INSERT INTO task_work_events(task,revision,day,open)
SELECT id,rev,MAX(created,COALESCE(substr(touchedAt,1,10),created)),0
FROM tasks WHERE removed=0 AND id NOT LIKE '~%' AND status='Готово';
