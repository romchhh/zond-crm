ALTER TABLE `people` ADD `ganttRoles` text;

UPDATE people
SET fullTaskView=1, rev=rev+1
WHERE fullTaskView=0 AND replace(replace(replace(replace(trim(role),' ',''),'-',''),'‑',''),'–','') COLLATE NOCASE
  IN ('Артдиректор','АртДиректор','артдиректор','артДиректор','АРТДИРЕКТОР','artdirector');
