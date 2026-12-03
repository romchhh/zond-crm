<?php
declare(strict_types=1);

// Called on the private SQLite connection after schema migrations.
function initializeWorkspace(PDO $db): void
{
    $marker = "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='zond_initial_workspace'";
    if ($db->query($marker)->fetchColumn()) return;

    atomic($db, function () use ($db, $marker): void {
        // Another first request may have installed the snapshot while this one waited.
        if ($db->query($marker)->fetchColumn()) return;

        $tables = [
            'people', 'clients', 'deals', 'projects', 'tasks', 'logs', 'legacy_directory_clients',
            'incoming', 'task_work_events', 'client_files', 'project_files', 'ui_preferences',
            'intake_channels', 'intake_keys',
        ];
        $occupied = false;
        foreach ($tables as $table) {
            if ($db->query("SELECT 1 FROM $table LIMIT 1")->fetchColumn()) {
                $occupied = true;
                break;
            }
        }
        if (!$occupied) {
            $sql = file_get_contents(__DIR__ . '/initial-workspace.sql');
            if ($sql === false || trim($sql) === '') {
                throw new RuntimeException('Initial workspace unavailable');
            }
            $db->exec($sql);
        }

        $db->exec('CREATE TABLE zond_initial_workspace (result TEXT NOT NULL, installed_at TEXT NOT NULL)');
        stmt($db, 'INSERT INTO zond_initial_workspace VALUES (?, ?)', [
            $occupied ? 'existing_database_preserved' : 'snapshot_loaded', gmdate('c'),
        ]);
    });
}
