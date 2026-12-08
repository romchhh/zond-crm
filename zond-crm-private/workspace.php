<?php
declare(strict_types=1);
require_once __DIR__.'/preferences.php';
function permissions(array $me): array {
    $tabs=array_fill_keys($me['tabs'],true);
    $crm=isset($tabs['inbox'])||isset($tabs['deals']);
    $time=isset($tabs['time'])||isset($tabs['tasks']);
    return ['tabs'=>$tabs,'crm'=>$crm,'time'=>$time,'work'=>$time||isset($tabs['projects']),
            'write'=>['people'=>($me['owner']||($me['superAdmin']??false)),'projects'=>($me['owner']||($me['superAdmin']??false)),'tasks'=>isset($tabs['tasks']),
                'deals'=>$crm,'clients'=>isset($tabs['clients']),'logs'=>$time]];
}
function ganttRoster(PDO $db,string $personId): array {
    $config=json_decode(file_get_contents(__DIR__.'/work-scope.json'),true,512,JSON_THROW_ON_ERROR);
    return array_values(array_filter(stmt($db,$config['roster'],[$personId])->fetchAll(),
        fn($member)=>$member['id']===$personId || (!$member['superAdmin'] && !ganttRoleMatches('exclude',$member['role']))));
}
function taskRecipients(PDO $db,array $me): array {
    if (empty($me['fullTaskView']) || !ganttRoleMatches('director',$me['role'])) return [];
    return array_column(array_filter(ganttRoster($db,$me['id']),
        fn($m)=>$m['id']===$me['id'] || ganttRoleMatches('designer',$m['role'])),'id');
}
function workspace(PDO $db,array $me): array {
    $p=permissions($me); $tabs=$p['tabs']; $q=[];
    if (isset($tabs['team'])||$p['work']||$p['crm']) $q['people']=isset($tabs['team'])?'SELECT * FROM people':'SELECT id,name,role FROM people';
    $limited=!($me['owner']||($me['superAdmin']??false)||($me['fullTaskView']??false));
    $admin=$me['owner']||($me['superAdmin']??false);
    $config=json_decode(file_get_contents(__DIR__.'/work-scope.json'),true,512,JSON_THROW_ON_ERROR);
    $crew=[$me['id']];
    if (!$limited && !$admin && $p['work']) {
        $roster=ganttRoster($db,$me['id']);
        $crew=array_column($roster,'id');
    }
    $scope=$admin?'':$config['sql'];
    $scopeArgs=$admin?[]:[json_encode($crew,JSON_THROW_ON_ERROR)];
    if (!$admin && isset($q['people']) && !isset($tabs['team']) && !$p['crm']) $q['people'].=' WHERE id IN (SELECT id FROM crew)';
    $converted='c.id IN (SELECT id FROM directory_clients)';
    if (isset($tabs['clients']) || $p['crm']) {
        $columns=isset($tabs['clients'])?"c.*,$converted AS isCustomer":"c.id,c.name";
        $archive=isset($tabs['deals']);
        $q['clients']="SELECT ".$columns.($archive?",COALESCE(hrs.total,0) AS archiveHours":"")." FROM clients c".($archive?" LEFT JOIN (SELECT p.client,SUM(l.hours) AS total FROM main.current_time_logs l JOIN main.tasks t ON t.id=l.task JOIN main.projects p ON p.id=t.project WHERE l.entryType='actual' GROUP BY p.client) hrs ON hrs.client=c.id":"").(" WHERE c.projectContact=0".($p['crm']?"":" AND ".$converted));
    }
    if ($p['crm']) {
        $q['deals']='SELECT d.id,d.rev,d.created,d.name,d.client,d.stage,d.converted,d.history,d.amount,d.source,d.qualification,d.reason,d.next,d.follow,d.contract,d.person,c.contact,c.contactPerson,c.phone,c.email,(SELECT MIN(i.at) FROM incoming i WHERE i.deal=d.id) AS receivedAt FROM deals d JOIN clients c ON c.id=d.client';
        $q['incoming']='SELECT * FROM incoming ORDER BY at DESC';
    }
    if ($p['work']) {
        $catalog=projectCatalog();
        // Do not auto-recreate projects for deals — that undoes intentional project deletes.
        // New deals still get a project via addFromDeal on create/intake.
        $q['projects']=isset($tabs['projects']) ? $catalog['cards'] : 'SELECT p.id,p.name,p.created,p.color,p.client,p.assignees,p.ganttHidden FROM projects p';
    }
    if (isset($tabs['tasks'])) $q['tasks']='SELECT * FROM tasks';
    elseif ($p['time']) $q['tasks']=isset($tabs['projects'])?'SELECT id,name,project,assignees,person,status,timeChange FROM tasks':'SELECT id,name,project,assignees,person,timeChange FROM tasks';
    elseif (isset($tabs['projects'])) $q['tasks']='SELECT id,project,status FROM tasks';
    if (isset($q['tasks'])) $q['tasks'].=" WHERE removed=0 AND id NOT LIKE '~%'";
    if ($p['time']) $q['logs']='SELECT l.*,t.project AS projectId,t.name AS taskName,t.removed AS taskRemoved FROM logs l JOIN main.tasks t ON t.id=l.task WHERE t.removed=0';
    elseif (isset($tabs['projects'])) $q['logs']="SELECT l.task,t.project AS projectId,SUM(l.hours) AS hours FROM logs l JOIN main.tasks t ON t.id=l.task WHERE t.removed=0 AND l.entryType='actual' GROUP BY l.task,t.project";
    $data=array_fill_keys([...TABLES,'incoming'],[]);
    if (!$admin) $data['ganttCrew']=$crew;
    if (isset($roster,$tabs['tasks']) && ganttRoleMatches('director',$me['role'])) {
        $data['taskRecipients']=array_column(array_filter($roster,
            fn($member)=>$member['id']===$me['id'] || ganttRoleMatches('designer',$member['role'])),'id');
    }
    $db->beginTransaction();
    try {
        foreach($q as $k=>$sql) $data[$k]=stmt($db,$scope.$sql,$scopeArgs)->fetchAll();
        if (isset($tabs['time'])) $data['completions']=stmt($db,$catalog['completions'],[(int)$admin,json_encode($crew)])->fetchAll();
        if (isset($tabs['projects'])) $data['projectWork']=$db->query($catalog['work'])->fetchAll();
        if (isset($tabs['projects']) || isset($tabs['tasks'])) {
            $data['workChoices']=['projects'=>$db->query($catalog['catalog'])->fetchAll(),
                'deals'=>isset($tabs['projects']) && ($me['owner']||($me['superAdmin']??false)||($me['createProjects']??1)) ? $db->query('SELECT id,name,client FROM deals ORDER BY created DESC,rowid DESC')->fetchAll() : []];
        }
        foreach ($data['projects'] as &$pr) {if (!empty($pr['card'])) $pr['card']=json_decode($pr['card'],true,512,JSON_THROW_ON_ERROR);}
        unset($pr);
        if (isset($tabs['channels'])) $data['channelCounts']=(object)$db->query('SELECT source,COUNT(*) FROM incoming GROUP BY source')->fetchAll(PDO::FETCH_KEY_PAIR);
        if (isset($tabs['overview']) && !($me['owner']||($me['superAdmin']??false))) {
            $total=one($db,$scope."SELECT (SELECT COUNT(DISTINCT project) FROM tasks WHERE removed=0 AND status<>'Готово') AS projects,
                (SELECT COALESCE(SUM(amount),0) FROM deals WHERE stage NOT IN ('В работе','Закрыта','Архив')) AS pipeline,
                (SELECT COUNT(*) FROM deals WHERE stage NOT IN ('В работе','Закрыта','Архив')) AS deals,
                (SELECT COUNT(*) FROM tasks WHERE removed=0 AND status='В работе') AS active,
                (SELECT COUNT(*) FROM tasks WHERE removed=0 AND status<>'Готово') AS open",$scopeArgs);
            $day=kyivDay();
            foreach([7,14,30] as $n) {
                $start=(new DateTimeImmutable($day))->modify('-'.($n-1).' days')->format('Y-m-d');
                $total['hours'][$n]=stmt($db,$scope."SELECT COALESCE(SUM(hours),0) FROM logs WHERE entryType='actual' AND day BETWEEN ? AND ?",[...$scopeArgs,$start,$day])->fetchColumn();
            }
            $data['overview']=$total;
        }
        $db->commit();
    } catch(Throwable $e){$db->rollBack();throw $e;}
    if ($p['work'] && !($me['owner']||($me['superAdmin']??false)) && $data['projects']) {
        $ids=array_flip(stmt($db,'SELECT project FROM work_project_members WHERE person=?',[$me['id']])->fetchAll(PDO::FETCH_COLUMN));
        foreach($data['projects'] as &$project) $project['canLogTime']=isset($ids[$project['id']]);unset($project);
    }
    $me['preferences']=readPreferences($db,$me['id']);
    return ['me'=>$me,'data'=>$data];
}
function validDate(mixed $s): bool {
    return is_string($s) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$s,$m) && checkdate((int)$m[2],(int)$m[3],(int)$m[1]);
}
function relatedId(mixed $value): string {
    if (!is_string($value)||!preg_match('/^[-a-zA-Z0-9_]{1,120}$/D',$value)) fail('Проверьте связанную запись.');
    return $value;
}
function valuesFor(string $k,array $v): array {
    $out=[];
    if ($k!=='logs') $out['name']=textField($v,'name',160,true);
    $choices=[
        'stages'=>['Новый лид','Переговоры','Предложение','Договор','В работе','Закрыта','Архив'],
        'statuses'=>['Запланирована','В работе','На проверке','Готово'],
        'sources'=>['Вручную','Сайт','Telegram','Рекомендация','Google Ads','Instagram','Почта','Телефон'],
        'qualifications'=>['Не разобран','Квалифицирован','Неквалифицирован']];
    $pick=function($key,$allowed) use($v){if (!in_array($v[$key]??null,$allowed,true)) fail("Проверьте поле «$key».");return $v[$key];};
    $num=function($key,$min,$max,$int=false)use($v){
        $n=$v[$key]??null; if ((!is_int($n)&&!is_float($n)) || !is_finite((float)$n)||$n<$min||$n>$max||($int && (int)$n!=$n)) fail("Проверьте поле «$key».");
        return $int?(int)$n:$n;
    };
    $day=function($key,$optional=false)use($v){
        $s=$v[$key]??null;if (!validDate($s)&&!($optional&&$s==='')) fail('Проверьте дату.');return $s;
    };
    if ($k==='people') {
        $out['email']=emailField($v);$out['role']=textField($v,'role',80,true);
        if (array_key_exists('createProjects',$v)) $out['createProjects']=$num('createProjects',0,1,true);
        if (array_key_exists('ganttRoles',$v)) {
            $roles=$v['ganttRoles'];
            if ($roles!==null) {
                if (!is_array($roles)||!array_is_list($roles)||count($roles)>200) fail('Проверьте список ролей.');
                foreach($roles as $role) textField(['role'=>$role],'role',80,true);
            }
            $out['ganttRoles']=$roles===null?null:json_encode(array_values(array_unique($roles)),JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
        }
        if (array_key_exists('fullTaskView',$v)) {
            if (!in_array($v['fullTaskView'],[0,1],true)) fail('Проверьте настройку просмотра Task Manager.');
            $out['fullTaskView']=$v['fullTaskView'];
        }
        if (array_key_exists('superAdmin',$v)) {
            if (!in_array($v['superAdmin'],[0,1],true)) fail('Проверьте уровень доступа.');
            $out['superAdmin']=$v['superAdmin'];
        }
        if (array_key_exists('tabs',$v)) {
            if (!is_array($v['tabs'])||!array_is_list($v['tabs'])||count($v['tabs'])>count(TABS)) fail('Проверьте вкладки.');
            foreach($v['tabs'] as $tab) if (!in_array($tab,TABS,true)) fail('Неизвестная вкладка.');
            $out['tabs']=json_encode(array_values(array_unique($v['tabs'])),JSON_THROW_ON_ERROR);
        }
    }
    if ($k==='clients') {
        foreach (['contact','notes'] as $key) $out[$key]=textField($v,$key,2000);
        foreach (['contactPerson'=>160,'phone'=>64,'email'=>254,'companyUrl'=>2048,'projectUrl'=>2048] as $key=>$max) {
            if (array_key_exists($key,$v)) $out[$key]=textField($v,$key,$max);
        }
        if (!empty($out['email']) && !filter_var($out['email'],FILTER_VALIDATE_EMAIL)) fail('Проверьте email.');
        foreach (['companyUrl','projectUrl'] as $key) if (!empty($out[$key])) checkWebLink($out[$key]);
    }
    if ($k==='deals' || ($k==='projects' && !empty($v['client']))) $out['client']=relatedId($v['client']??null);
    if (in_array($k,['deals','tasks'],true)) $out['person']=isset($v['person'])?relatedId($v['person']):null;
    if ($k==='deals') {
        $out['stage']=$pick('stage',$choices['stages']);$out['amount']=$num('amount',0,1e12);
        $out['source']=$pick('source',$choices['sources']);$out['qualification']=$pick('qualification',$choices['qualifications']);
        foreach(['reason','next','contract'] as $key) $out[$key]=textField($v,$key,2000);
        $out['follow']=$day('follow',true);
    }
    if (in_array($k,['projects','tasks'],true) && array_key_exists('assignees',$v)) {
        if (!is_array($v['assignees']) || !array_is_list($v['assignees'])) fail('Проверьте ответственных.');
        $out['assignees']=array_values(array_unique(array_map('relatedId',$v['assignees'])));
    }
    if ($k==='projects') { $out['deal']=isset($v['deal'])?relatedId($v['deal']):null;$out['color']=$num('color',0,5,true);if (isset($v['ganttHidden'])) $out['ganttHidden']=$num('ganttHidden',0,1,true); }
    if ($k==='projects' && isset($v['card'])) {
        if (!is_array($v['card'])) fail('Проверьте поля проекта.');
        $card=[];
        foreach (['company'=>160,'contactPerson'=>160,'phone'=>64,'email'=>254,'companyUrl'=>2048,'projectUrl'=>2048,'notes'=>2000] as $field=>$len)
            $card[$field]=textField($v['card'],$field,$len);
        if ($card['email']!=='' && !filter_var($card['email'],FILTER_VALIDATE_EMAIL)) fail('Проверьте email.');
        foreach (['companyUrl','projectUrl'] as $field) if ($card[$field]!=='') checkWebLink($card[$field]);
        $out['card']=json_encode($card,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
    }
    if ($k==='tasks') {
        $out['project']=relatedId($v['project']??null);$out['status']=$pick('status',$choices['statuses']);
        $out['start']=$day('start');$out['end']=$day('end');$out['plan']=$num('plan',0,100000);
        if (array_key_exists('slot',$v)) $out['slot']=isset($v['slot'])?$num('slot',8,19,true):null;
        if (isset($out['slot']) && ($out['slot']+$out['plan']>20 || $out['plan']<1 || $out['plan']>8 || floor($out['plan'])!=$out['plan'])) fail('Проверьте длительность задачи.');
        if ($out['start']>$out['end']) fail('Проверьте период задачи.');
    }
    if ($k==='logs') {
        $ref=$v['task']??null;$out['task']=is_string($ref)&&str_starts_with($ref,'~')?'~'.relatedId(substr($ref,1)):relatedId($ref);$out['person']=relatedId($v['person']??null);$out['day']=$day('day');
        $out['entryType']=$pick('entryType',['actual','plan']);
        $out['startHour']=isset($v['startHour'])?$num('startHour',8,19,true):null;
        $out['hours']=$num('hours',0,24);
        if ($out['startHour']===null) {
            if ($out['entryType']!=='actual'||$out['hours']<=0) fail('Проверьте часы.');
        } else {
            $out['hours']=$num('hours',1,8,true);
            if ($out['startHour']+$out['hours']>20) fail('Блок должен завершаться до 20:00.');
        }
    }
    return $out;
}
function purgeProject(PDO $db,string $pid): void {
    $tasks=stmt($db,'SELECT id FROM tasks WHERE project=?',[$pid])->fetchAll(PDO::FETCH_COLUMN);
    foreach ($tasks as $tid) {
        stmt($db,'DELETE FROM logs WHERE task=?',[$tid]);
        stmt($db,'DELETE FROM task_work_events WHERE task=?',[$tid]);
        stmt($db,'DELETE FROM tasks WHERE id=?',[$tid]);
    }
    stmt($db,'DELETE FROM project_files WHERE project=?',[$pid]);
    stmt($db,'DELETE FROM projects WHERE id=?',[$pid]);
}
function maybeDeleteUnusedClient(PDO $db,string $client,bool $includeProjectContact=false): void {
    if (one($db,'SELECT 1 FROM deals WHERE client=? LIMIT 1',[$client])) return;
    if (one($db,'SELECT 1 FROM projects WHERE client=? LIMIT 1',[$client])) return;
    if (one($db,'SELECT 1 FROM legacy_directory_clients WHERE id=?',[$client])) return;
    if (one($db,'SELECT 1 FROM client_files WHERE client=? LIMIT 1',[$client])) return;
    if ($includeProjectContact) stmt($db,'DELETE FROM clients WHERE id=?',[$client]);
    else stmt($db,'DELETE FROM clients WHERE id=? AND projectContact=0',[$client]);
}
function saveRecord(PDO $db,array $cfg,array $me,array $body): array {
    $k=$body['kind']??'';if (!is_string($k)||!in_array($k,TABLES,true)) fail('Неизвестный тип записи.');
    if (!empty($me['preview'])) {$me['owner']=false;$me['superAdmin']=false;}
    $permissions=permissions($me);
    if (array_key_exists('action',$body)) {
        if (($body['action']??null)!=='delete') fail('Неизвестное действие.',400);
        $rev=$body['rev']??null;if (!is_int($rev)||$rev<1) fail('Проверьте версию записи.');
        $id=relatedId($body['id']??null);
        if ($k==='tasks') {
            if (!isset($permissions['tabs']['tasks'])) fail('Недостаточно прав.',403);
            $stmt=stmt($db,projectCatalog()['removeTask'],[gmdate('Y-m-d\TH:i:s\Z'),$id,$rev,(int)($me['owner']||($me['superAdmin']??false)),$me['id'],json_encode(taskRecipients($db,$me))]);
            if (!$stmt->rowCount()) fail('Задача изменилась или недоступна для удаления.',409);
            return ['saved'=>true];
        }
        if ($k==='deals') {
            if (empty($permissions['write']['deals']) || !empty($me['preview'])) fail('Недостаточно прав.',403);
            return atomic($db,function()use($db,$id,$rev){
                $old=one($db,'SELECT id,rev,client FROM deals WHERE id=?',[$id]);
                if (!$old || (int)$old['rev']!==$rev) fail('Заявка уже изменилась. Обновите страницу.',409);
                $projects=stmt($db,'SELECT id FROM projects WHERE deal=?',[$id])->fetchAll(PDO::FETCH_COLUMN);
                foreach ($projects as $pid) {
                    $busy=one($db,'SELECT 1 FROM tasks WHERE project=? AND removed=0 LIMIT 1',[$pid])
                        || one($db,'SELECT 1 FROM logs l JOIN tasks t ON t.id=l.task WHERE t.project=? LIMIT 1',[$pid])
                        || one($db,'SELECT 1 FROM project_files WHERE project=? LIMIT 1',[$pid]);
                    if ($busy) {
                        stmt($db,'UPDATE projects SET deal=NULL,rev=rev+1 WHERE id=?',[$pid]);
                        continue;
                    }
                    purgeProject($db,$pid);
                }
                stmt($db,'DELETE FROM incoming WHERE deal=?',[$id]);
                $stmt=stmt($db,'DELETE FROM deals WHERE id=? AND rev=?',[$id,$rev]);
                if (!$stmt->rowCount()) fail('Заявка уже изменилась. Обновите страницу.',409);
                maybeDeleteUnusedClient($db,$old['client']);
                return ['saved'=>true];
            });
        }
        if ($k==='projects') {
            if (!empty($me['preview'])) fail('Недостаточно прав.',403);
            $admin=$me['owner']||($me['superAdmin']??false);
            return atomic($db,function()use($db,$me,$id,$rev,$admin){
                $old=one($db,'SELECT id,rev,client,createdBy FROM projects WHERE id=?',[$id]);
                if (!$old || (int)$old['rev']!==$rev) fail('Проект уже изменился. Обновите страницу.',409);
                if (!$admin && ($old['createdBy']??null)!==$me['id']) fail('Недостаточно прав.',403);
                if (!$admin && !isset(permissions($me)['tabs']['projects'])) fail('Недостаточно прав.',403);
                purgeProject($db,$id);
                maybeDeleteUnusedClient($db,$old['client'],true);
                return ['saved'=>true];
            });
        }
        if ($k==='people') {
            if (empty($permissions['write']['people']) || !empty($me['preview'])) fail('Недостаточно прав.',403);
            if ($id===$me['id']) fail('Нельзя удалить собственный профиль.');
            return atomic($db,function()use($db,$id,$rev){
                $old=one($db,'SELECT id,rev,email FROM people WHERE id=?',[$id]);
                if (!$old || (int)$old['rev']!==$rev) fail('Участник уже изменился. Обновите страницу.',409);
                stmt($db,'UPDATE deals SET person=NULL,rev=rev+1 WHERE person=?',[$id]);
                foreach (stmt($db,'SELECT id,person,assignees FROM tasks')->fetchAll() as $task) {
                    $ids=json_decode($task['assignees']??'[]',true);
                    if (!is_array($ids)) $ids=[];
                    $had=in_array($id,$ids,true) || ($task['person']??null)===$id;
                    if (!$had) continue;
                    $ids=array_values(array_filter($ids,fn($x)=>$x!==$id));
                    $person=($task['person']??null)===$id ? ($ids[0]??null) : $task['person'];
                    stmt($db,'UPDATE tasks SET person=?,assignees=?,rev=rev+1 WHERE id=?',
                        [$person,json_encode($ids,JSON_THROW_ON_ERROR),$task['id']]);
                }
                foreach (stmt($db,'SELECT id,assignees FROM projects')->fetchAll() as $project) {
                    $ids=json_decode($project['assignees']??'[]',true);
                    if (!is_array($ids) || !in_array($id,$ids,true)) continue;
                    $ids=array_values(array_filter($ids,fn($x)=>$x!==$id));
                    stmt($db,'UPDATE projects SET assignees=?,rev=rev+1 WHERE id=?',
                        [json_encode($ids,JSON_THROW_ON_ERROR),$project['id']]);
                }
                stmt($db,'DELETE FROM logs WHERE person=?',[$id]);
                stmt($db,'DELETE FROM auth_sessions WHERE subject=?',[$id]);
                stmt($db,'DELETE FROM auth_codes WHERE subject=? OR email=?',[$id,$old['email']]);
                stmt($db,'DELETE FROM ui_preferences WHERE scope=?',['user/'.$id]);
                $stmt=stmt($db,'DELETE FROM people WHERE id=? AND rev=?',[$id,$rev]);
                if (!$stmt->rowCount()) fail('Участник уже изменился. Обновите страницу.',409);
                return ['saved'=>true];
            });
        }
        fail('Недостаточно прав.',403);
    }
    $selfCreate=($body['rev']??null)===0 && in_array($k,['tasks','projects'],true) && isset($permissions['tabs'][$k]);
    $admin=$me['owner']||($me['superAdmin']??false);
    $projectRight=isset($permissions['tabs']['projects']) && ($admin || ($me['createProjects']??1));
    if ($k==='projects' && !$admin && !$projectRight) fail('Недостаточно прав.',403);
    $ownEdit=$k==='projects' && !$admin && $projectRight && ($body['rev']??0)>0;
    if (!$ownEdit && !$selfCreate && !$permissions['write'][$k]) fail('Недостаточно прав.',403);
    $id=relatedId($body['id']??null);$rev=$body['rev']??null;
    if (!is_int($rev)||$rev<0||!is_array($body['values']??null)) fail('Некорректная версия или поля записи.');
    $v=valuesFor($k,$body['values']);
    if ($k==='people' && !$rev && !isset($v['fullTaskView'])) $v['fullTaskView']=(int)ganttRoleMatches('director',$v['role']);
    if (!empty($me['preview']) && !$ownEdit && !$selfCreate && $k!=='tasks' && ($k!=='logs' || $v['person']!==$me['id'] || $v['entryType']!=='actual')) fail('В режиме сотрудника можно записывать только его фактическое время.',403);
    if ($k==='logs') $v['recordedBy']=$me['signedIn']['id']??$me['id'];
    if ($k==='clients' && !$rev) fail('Начните с нового лида в воронке продаж.');
    if ($k==='clients' && !permissions($me)['crm'] && !one($db,'SELECT 1 FROM directory_clients WHERE id=?',[$id])) fail('Клиент недоступен.',403);
    if ($k==='clients' && (empty($v['companyUrl']) || empty($v['projectUrl']))) fail('Укажите ссылки на компанию и на проект.');
    if ($k==='people' && $v['email']===$cfg['owner']) fail('Владелец уже имеет полный доступ.');
    if ($k==='logs' && !($me['owner']||($me['superAdmin']??false)) && $v['person']!==$me['id']) fail('Можно учитывать только свои часы.',403);
    try {
        return atomic($db,function()use($db,$me,$body,$id,$k,$rev,$v) {
            $old=$rev?one($db,"SELECT * FROM $k WHERE id=?",[$id]):null;
            if ($k==='tasks' && !empty($old['removed'])) fail('Задача удалена.',409);
            if ($rev && (!$old || (int)$old['rev']!==$rev)) fail('Запись уже изменилась. Обновите страницу.',409);
            $admin=$me['owner']||($me['superAdmin']??false);
            if (in_array($k,['projects','tasks','logs'],true)) $v['touchedAt']=(new DateTimeImmutable('now',new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z');
            if ($k==='tasks' && (!$old || $old['timeChange']!==null || !one($db,'SELECT 1 FROM logs WHERE task=?',[$id]))) {
                $v['timeChange']=bin2hex(random_bytes(16));
            }
            if ($k==='projects') {
                if (!$rev) $v['createdBy']=$me['id'];
                if ($rev && !$admin) {
                    if ($old['createdBy']!==$me['id'] || (isset($v['ganttHidden']) && $v['ganttHidden']!=$old['ganttHidden'])) fail('Нет доступа к изменению проекта.',403);
                    unset($v['ganttHidden'],$v['assignees']);
                }
                if (!$rev && !$v['deal']) {
                    $v['client']=bin2hex(random_bytes(16));
                    $card=json_decode($v['card']??'{}',true);
                    stmt($db,"INSERT INTO clients(id,created,name,contact,notes,projectContact) VALUES(?,?,?,'','',1)",[$v['client'],kyivDay(),($card['company']??'')?:$v['name']]);
                }
            }
            if (!$admin && !$rev && $k==='tasks') {
                $ids=$v['assignees']??[$v['person']??$me['id']];
                if (!$ids) fail('Выберите ответственного за задачу.');
                $others=array_diff($ids,[$me['id']]);
                if ($others) {
                    if (empty($me['fullTaskView']) || !ganttRoleMatches('director',$me['role'])) fail('Можно назначить только себя.',403);
                    $designers=array_filter(ganttRoster($db,$me['id']),fn($m)=>ganttRoleMatches('designer',$m['role']));
                    if (array_diff($others,array_column($designers,'id'))) fail('Исполнитель вне вашей команды дизайнеров.',403);
                }
                if (!empty($v['person']) && !in_array($v['person'],$ids,true)) fail('Проверьте ответственных за задачу.');
                $v['assignees']=$ids;
            }
            if (!$admin && !$rev && $k==='projects') {
                if ((!empty($v['person']) && $v['person']!==$me['id']) || !empty($v['ganttHidden']) ||
                    (isset($v['assignees']) && $v['assignees']!==[$me['id']])) fail('Можно назначить только себя.',403);
                $v['assignees']=[$me['id']];
            }
            if ($k==='tasks' || $k==='projects') {
                if (!$admin && $k==='tasks' && $old) {
                    if (!one($db,'SELECT 1 FROM tasks WHERE id=? AND '.projectCatalog()['manageTaskScope'],[$id,$me['id'],json_encode(taskRecipients($db,$me))])) fail('Задача недоступна.',403);
                    unset($v['person'],$v['assignees']);
                } else {
                    $ids=$v['assignees']??null;
                    if ($ids===null && $k==='tasks') {
                        $others=array_filter(json_decode($old['assignees']??'[]',true),fn($x)=>$x!==($old['person']??null));
                        $ids=array_values(array_unique(array_filter([$v['person'],...$others],fn($x)=>$x!==null)));
                    }
                    if ($k==='tasks' && !$ids && $v['plan']>0) fail('Выберите исполнителя для учёта часов.');
                    if ($ids!==null) {
                        if ($k==='projects' && !$admin && $ids!==[$me['id']]) fail('Можно создать задачу только для себя.',403);
                        $v['assignees']=json_encode($ids,JSON_THROW_ON_ERROR);
                        if (one($db,'SELECT 1 FROM json_each(?) m WHERE NOT EXISTS (SELECT 1 FROM people WHERE id=m.value) LIMIT 1',[$v['assignees']])) fail('Проверьте выбранных ответственных.');
                        if ($k==='tasks') $v['person']=$ids[0]??null;
                    }
                }
            }
            if ($k==='logs' && !$admin && $v['entryType']==='plan') fail('План назначает суперадмин.',403);
            $direct=$k==='logs' && str_starts_with($v['task'],'~');
            if ($direct && !$old) {
                $project=substr($v['task'],1);
                if (!$admin && !one($db,'SELECT 1 FROM work_project_members WHERE project=? AND person=?',[$project,$me['id']])) fail('Проект недоступен.',403);
                stmt($db,"INSERT INTO tasks(id,created,name,project,start,end,status,plan)
                  SELECT ?,?,'Время по проекту',p.id,?,?,'Готово',0 FROM projects p WHERE p.id=? AND p.ganttHidden=0 ON CONFLICT(id) DO NOTHING",[$v['task'],kyivDay(),$v['day'],$v['day'],$project]);
            }
            if (!$direct && !$admin && $k==='logs' && (!$old || $v['task']!==$old['task']) && !one($db,'SELECT 1 FROM task_crew WHERE task=? AND person=?',[$v['task'],$me['id']])) fail('Задача недоступна.',403);
            if ($k==='logs') {
                if (!$old && one($db,'SELECT 1 FROM tasks WHERE id=? AND timeChange IS NOT NULL',[$v['task']])) fail('Часы этой задачи учитываются автоматически.',409);
                if (one($db,'SELECT 1 FROM tasks WHERE id=? AND removed=1',[$v['task']])) fail('Задача удалена.',409);
                if ($old && !($me['owner']||($me['superAdmin']??false)) && $old['person']!==$me['id']) fail('Можно учитывать только свои часы.',403);
                if ($v['startHour']===null && (!$old || $old['startHour']!==null)) fail('Укажите время начала блока.');
                if ($v['startHour']!==null && one($db,'SELECT id FROM current_time_logs WHERE person=? AND day=? AND id<>? AND startHour < ? AND startHour+hours > ? LIMIT 1',
                    [$v['person'],$v['day'],$id,$v['startHour']+$v['hours'],$v['startHour']])) fail('Это время исполнителя уже занято.',409);
            }
            if ($k==='projects') {
                if ($v['deal'] && !one($db,'SELECT 1 FROM deals WHERE id=? AND client=?',[$v['deal'],$v['client']??null])) fail('Проверьте сделку проекта.');
                if ($old && ($old['client']!==$v['client'] || $old['deal']!==$v['deal'])) fail('Проект закреплён за сделкой.');
            }
            if ($k==='tasks' || $k==='logs') {
                $key=$k==='tasks'?'project':'task';
                $from=$k==='tasks'?'projects p':'tasks t JOIN projects p ON p.id=t.project';
                $target=$k==='tasks'?'p.id':'t.id';
                if (($old && $old[$key]!==$v[$key]) || !one($db,"SELECT 1 FROM $from WHERE $target=? AND p.ganttHidden=0",[$v[$key]])) fail('Выберите доступный проект.');
            }
            if ($k==='deals') {
                if ($old && $old['client']!==$v['client']) fail('Клиент закреплён за сделкой.');
                if (!$old && $v['stage']!=='Новый лид') fail('Новый лид должен начать в первой колонке.');
                $journal=json_decode($old['history']??'[]',true,512,JSON_THROW_ON_ERROR);
                $changes=[];
                foreach (['stage','contract','name','qualification','amount','person','next','follow','reason','source'] as $key) {
                    if ($old ? $old[$key] != $v[$key] : !empty($v[$key])) $changes[$key]=$v[$key];
                }
                if ($changes) $journal[]=['at'=>gmdate('Y-m-d\TH:i:s\Z'),'by'=>$me['name'],'changes'=>$changes];
                $v['history']=json_encode($journal,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
                $v['converted']=(int)(!empty($old['converted']) || $v['stage']==='В работе');
            }
            if ($k==='deals' && !$rev && isset($body['newClient'])) {
                if (!is_array($body['newClient'])) fail('Проверьте клиента.');
                $c=valuesFor('clients',$body['newClient']+['name'=>$body['newClient']['name']??$v['name']??'']);
                if (empty($c['phone']) && empty($c['email']) && empty($c['contact'])) fail('Укажите телефон, email или Telegram.');
                stmt($db,'INSERT INTO clients(id,created,name,contact,notes,contactPerson,phone,email) VALUES(?,?,?,?,?,?,?,?)',
                    [$v['client'],kyivDay(),$c['name'],$c['contact'],$c['notes'],$c['contactPerson']??null,$c['phone']??'',$c['email']??'']);
            }
            if ($k==='deals' && $rev && isset($body['clientCard']) && is_array($body['clientCard'])) {
                $card=$body['clientCard'];
                $contactPerson=textField($card+['contactPerson'=>''],'contactPerson',160);
                $phone=textField($card+['phone'=>''],'phone',64);
                $email=textField($card+['email'=>''],'email',254);
                $contact=textField($card+['contact'=>''],'contact',2000);
                $notes=textField($card+['notes'=>''],'notes',2000);
                if ($email!=='' && !filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Проверьте email.');
                if ($phone==='' && $email==='' && $contact==='' && $contactPerson==='') fail('Укажите хотя бы один контакт клиента.');
                stmt($db,'UPDATE clients SET contactPerson=?,phone=?,email=?,contact=?,notes=?,rev=rev+1 WHERE id=?',
                    [$contactPerson,$phone,$email,$contact,$notes,$v['client']]);
            }
            $keys=array_keys($v); // valuesFor creates the allowlisted column names.
            if ($rev) {
                $assign=implode(',',array_map(fn($s)=>"$s=?",$keys));
                stmt($db,"UPDATE $k SET $assign, rev=rev+1 WHERE id=?",[...array_values($v),$id]);
                if ($k==='people') {
                    $privilegeChanged=$v['email']!==$old['email']
                        || (int)($v['superAdmin']??$old['superAdmin'])!==(int)$old['superAdmin']
                        || (string)($v['tabs']??$old['tabs'])!==(string)$old['tabs']
                        || (int)($v['fullTaskView']??$old['fullTaskView'])!==(int)$old['fullTaskView']
                        || (int)($v['createProjects']??$old['createProjects'])!==(int)$old['createProjects']
                        || (string)($v['role']??$old['role'])!==(string)$old['role']
                        || (string)($v['ganttRoles']??$old['ganttRoles'])!==(string)($old['ganttRoles']??'');
                    if ($privilegeChanged) {
                        stmt($db,'DELETE FROM auth_sessions WHERE subject=?',[$id]);
                        stmt($db,'DELETE FROM auth_codes WHERE subject=? OR email=? OR email=?',[$id,$old['email'],$v['email']]);
                    }
                }
            } else {
                $fields=implode(',',['id','created',...$keys]);$marks=implode(',',array_fill(0,count($keys)+2,'?'));
                stmt($db,"INSERT INTO $k ($fields) VALUES ($marks)",[$id,kyivDay(),...array_values($v)]);
            }
            if ($k==='deals' && !$rev) stmt($db,projectCatalog()['addFromDeal'],[$id]);
            if ($k==='tasks') stmt($db,projectCatalog()['recordTaskState'],[kyivDay(),$id,$rev+1]);
            if ($k==='tasks' && isset($v['timeChange'])) {
                stmt($db,projectCatalog()['trimTaskHours'],[$id,$v['timeChange']]);
                stmt($db,projectCatalog()['syncTaskHours'],[$me['signedIn']['id']??$me['id'],$id,$v['timeChange']]);
            }
            return ['saved'=>true];
        });
    } catch(PDOException $e) {if ($e->getCode()==='23000') fail('Проверьте email и связанные записи. Возможно, запись уже есть.',409);throw $e;}
}
