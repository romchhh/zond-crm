<?php
declare(strict_types=1);
require __DIR__.'/../backend.php';require __DIR__.'/../env.php';require __DIR__.'/../auth.php';require __DIR__.'/../workspace.php';require __DIR__.'/../intake.php';require __DIR__.'/../ringostat.php';require __DIR__.'/../materials.php';require __DIR__.'/../channel-settings.php';
function respond(array $r,int $status=200): void {echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);}
function ok($v,string $name):void {if(!$v) throw new RuntimeException($name);echo "OK $name\n";}
function denied(callable $f,int $status,string $name):void{try{$f();}catch(HttpError $e){ok($e->getCode()===$status,$name);return;}throw new RuntimeException($name);}
$dir=sys_get_temp_dir().'/zond-test-'.bin2hex(random_bytes(6));
try {
    $fixture=new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    $migrations=glob(__DIR__.'/../migrations/*.sql');sort($migrations);
    foreach ($migrations as $migration) {
        if (str_starts_with(basename($migration),'0006_')) {
            $fixture->exec("INSERT INTO clients(id,created,name,contact,notes) VALUES('old','2026-01-01','Старый клиент','Контакт','Заметка'),('prospect','2026-01-01','Старое обращение','','')");
            $fixture->exec("INSERT INTO deals(id,client,created,name,stage,amount,source,contract,next,follow) VALUES('prior','prospect','2026-01-01','Заявка','Новый лид',0,'Вручную','','','')");
        }
        if (str_starts_with(basename($migration),'0009_')) {
            $fixture->exec("INSERT INTO clients(id,created,name,contact,notes) VALUES('new','2026-02-01','Новый контакт','','')");
            $fixture->exec("INSERT INTO deals(id,client,created,name,stage,amount,source,contract,next,follow) VALUES('recent','new','2026-02-01','Заявка','Новый лид',0,'Вручную','','','')");
        }
        if (str_starts_with(basename($migration),'0010_')) {
            $fixture->exec("UPDATE deals SET stage='В работе' WHERE id='prior'");
        }
        $fixture->exec(file_get_contents($migration));
    }
    ok($fixture->query('SELECT id FROM directory_clients ORDER BY id')->fetchAll(PDO::FETCH_COLUMN)===['old','prospect'],'directory restores prior clients and excludes new prospects');
    ok($fixture->query("SELECT notes FROM clients WHERE id='old'")->fetchColumn()==='Заметка','legacy notes preserved');
    ok($fixture->query("SELECT count(*) FROM projects WHERE deal='prior' AND client='prospect'")->fetchColumn()==1,'migration supplies missing active project');
    $db=connectDb($dir);$key=authSecret($dir);$now=time();
    $cfg=['owner'=>'owner@example.test'];$email=$cfg['owner'];$ip='127.0.0.1';
    $issue=fn($address,$time)=>issueCode($db,$cfg,$key,$address,$ip,$time);
    $verify=fn($address,$r,$code,$time)=>redeem($db,$cfg,$key,$address,$r['challenge'],$code,$ip,$time);
    $r=$issue($email,$now);
    ok((bool)preg_match('/^\d{6}$/D',$r['delivery']),'six-digit code');
    $cool=$issue($email,$now+1);
    ok($cool['delivery']===null && !empty($cool['cooldown']),'resend cooldown');
    ok($issue('nobody@example.test',$now)['delivery']===null,'unknown address receives no code');
    ok(normalizeOrigin('https://crm.zond.agency/')==='https://crm.zond.agency','origin trailing slash normalized');
    ok(normalizeOrigin('https://crm.zond.agency:443')==='https://crm.zond.agency','origin default https port stripped');
    denied(fn()=>normalizeOrigin('crm.zond.agency'),503,'origin requires scheme');
    $session=$verify($email,$r,$r['delivery'],$now+1);
    $owner=sessionViewer($db,$cfg,$session);
    ok($owner['owner'] && count($owner['tabs'])===9,'owner session');
    ok($verify($email,$r,$r['delivery'],$now+1)===null,'single-use');
    $r=$issue($email,$now+90);
    ok($verify($email,$r,$r['delivery'],$now+690)===null,'expiry');
    $r=$issue($email,$now+701);$wrong=$r['delivery']==='000000'?'000001':'000000';
    for($i=0;$i<5;$i++) $verify($email,$r,$wrong,$now+702);
    ok($verify($email,$r,$r['delivery'],$now+703)===null,'attempt limit');
    $save=fn($who,$kind,$id,$v,$rev=0)=>saveRecord($db,$cfg,$who,['kind'=>$kind,'id'=>$id,'values'=>$v,'rev'=>$rev]);
    $person=['name'=>'Тест Дизайнер','role'=>'Другая роль','email'=>'designer@example.test','tabs'=>['tasks']];
    $save($owner,'people','person',$person);$r=$issue($person['email'],$now);$token=$verify($person['email'],$r,$r['delivery'],$now);
    $designer=sessionViewer($db,$cfg,$token);ok($designer['tabs']===['tasks'],'custom role and assigned tabs');
    $event=['source'=>'Telegram','event_id'=>'1','thread_id'=>'42','client'=>'Test','contact'=>'@unit','name'=>'Тестовый лид'];
    [$d,$status]=receiveLead($db,$event);ok($status===201,'intake');
    ok(receiveLead($db,$event)[1]===200,'intake idempotency');$event['event_id']='2';
    ok(receiveLead($db,$event)[0]['id']===$d['id'],'thread reuse');
    $ws=workspace($db,$owner)['data'];ok(count($ws['deals'])===1 && count($ws['incoming'])===2,'inbox and pipeline share a lead');
    $lead=$ws['deals'][0];$lead['name']='Новый контакт';$lead['client']='manual-company';
    $newClient=['name'=>$lead['name'],'contact'=>'','notes'=>'','contactPerson'=>'','phone'=>'001234567','email'=>''];
    $manual=['kind'=>'deals','id'=>'manual','rev'=>0,'values'=>$lead,'newClient'=>$newClient];
    saveRecord($db,$cfg,$owner,$manual);
    $record=one($db,'SELECT * FROM clients WHERE id=?',[$lead['client']]);
    ok($record['name']===$lead['name'] && $record['phone']==='001234567' && $record['email']==='', 'manual lead creates its own structured client');
    $card=$newClient+['companyUrl'=>'https://example.test','projectUrl'=>'https://example.test/project'];
    $card['contactPerson']='Мария';$card['email']='maria@example.test';
    $save($owner,'clients',$lead['client'],$card,1);
    $saved=one($db,'SELECT * FROM clients WHERE id=?',[$lead['client']]);
    ok($saved['contactPerson']==='Мария' && $saved['email']===$card['email'] && $saved['projectUrl']===$card['projectUrl'], 'client card saves contacts and links');
    $manualDeal=one($db,"SELECT id,rev,client FROM deals WHERE id='manual'");
    saveRecord($db,$cfg,$owner,[
        'kind'=>'deals','id'=>$manualDeal['id'],'rev'=>(int)$manualDeal['rev'],
        'values'=>array_replace($lead,['client'=>$manualDeal['client'],'name'=>'Новый контакт','next'=>'Созвон','amount'=>1500,'person'=>null]),
        'clientCard'=>['contactPerson'=>'Иван','phone'=>'+380501112233','email'=>'ivan@example.test','contact'=>'@ivan_zond','notes'=>'Ждёт КП'],
    ]);
    $patched=one($db,'SELECT contactPerson,phone,email,contact,notes FROM clients WHERE id=?',[$manualDeal['client']]);
    ok($patched['contactPerson']==='Иван' && $patched['phone']==='+380501112233' && $patched['email']==='ivan@example.test'
        && $patched['contact']==='@ivan_zond' && $patched['notes']==='Ждёт КП','deal save updates client contacts');
    $dealSaved=one($db,'SELECT next,amount FROM deals WHERE id=?',[$manualDeal['id']]);
    ok($dealSaved['next']==='Созвон' && (float)$dealSaved['amount']===1500.0,'deal fields saved with client card');
    denied(fn()=>$save($owner,'clients','bad',$newClient),400,'both client card URLs required');
    $clean=workspace($db,$designer)['data'];
    ok(!$clean['deals'] && !$clean['incoming'] && !isset($clean['people'][0]['email']),'designer data projection');
    denied(fn()=>$save($designer,'people','other',$person),403,'owner-only team editing');
    $existing=$ws['deals'][0];$cid=$existing['client'];
    $project=['name'=>'Проект','client'=>$cid,'deal'=>$existing['id'],'color'=>0];
    ok(one($db,'SELECT id FROM projects WHERE deal=?',[$existing['id']]) && one($db,"SELECT id FROM projects WHERE deal='manual'"),'manual and incoming leads immediately receive projects');
    $clientsOnly=['id'=>'c-view','name'=>'Клиенты','owner'=>false,'tabs'=>['clients']];
    ok(!workspace($db,$clientsOnly)['data']['clients'],'new leads excluded from customers');
    $existing['stage']='В работе';$existing['contract']='D-1';
    $save($owner,'deals',$existing['id'],$existing,1);
    ok(count(workspace($db,$clientsOnly)['data']['clients'])===1,'promotion adds one client');
    $save($owner,'projects','project',['name'=>'Проект','client'=>$ws['clients'][0]['id'],'deal'=>$d['id'],'color'=>0]);
    $db->exec("INSERT INTO tasks(id,created,name,start,end,project,person,status,plan) VALUES('task','2026-11-30','Задача','2026-11-30','2026-12-01','project','person','В работе',8)");
    $block=['task'=>'task','person'=>'person','day'=>'2026-11-30','entryType'=>'plan','startHour'=>9,'hours'=>8];
    $save($owner,'logs','block',$block); denied(fn()=>$save($owner,'logs','overlap',$block),409,'calendar overlap');
    $block['entryType']='actual';$save($designer,'logs','block',$block,1);
    ok(workspace($db,$designer)['data']['logs'][0]['entryType']==='actual','convert planned block to actual hours');
    $save($owner,'logs','plan-only',['task'=>'task','person'=>'person','day'=>'2026-12-01','hours'=>3,'startHour'=>9,'entryType'=>'plan']);
    $existing['stage']='Закрыта';$existing['contract']='D-2';$save($owner,'deals',$existing['id'],$existing,2);
    $archive=workspace($db,$owner)['data'];$company=array_values(array_filter($archive['clients'],fn($c)=>$c['id']===$cid))[0];
    ok((int)$company['archiveHours']===8 && $company['isCustomer']==1,'closed client retained and planned hours excluded');
    ok(in_array('project',array_column($archive['workChoices']['projects'],'id'),true),'closed project stays selectable');
    $journal=json_decode(one($db,'SELECT history FROM deals WHERE id=?',[$existing['id']])['history'],true);
    ok(array_column(array_column($journal,'changes'),'contract')===['D-1','D-2'],'prior contracts and stages preserved');
    $save($owner,'logs','closed',array_replace($block,['day'=>'2026-12-07']));
    ok(one($db,"SELECT id FROM logs WHERE id='closed'"),'closed project accepts hours');
    $existing['stage']='Архив';$save($owner,'deals',$existing['id'],$existing,3);
    ok(one($db,'SELECT stage FROM deals WHERE id=?',[$existing['id']])['stage']==='Архив','closed deal archived');
    $existing['stage']='В работе';$save($owner,'deals',$existing['id'],$existing,4);
    $projects=stmt($db,'SELECT * FROM projects WHERE deal=? AND id<>?',[$existing['id'],'project'])->fetchAll();
    ok(count($projects)===1,'reopened deal retains its automatic project');
    $pr=$projects[0];$save($owner,'people','second',array_replace($person,['email'=>'second@example.test']));
    $save($owner,'projects',$pr['id'],array_replace($project,['assignees'=>['person','second']]),1);
    $second=array_replace($designer,['id'=>'second']);
    ok(count(workspace($db,$second)['data']['projects'])===1,'project member sees project before first task');
    $shared=['name'=>'Совместная','start'=>'2026-12-02','end'=>'2026-12-04','project'=>$pr['id'],'person'=>'person','assignees'=>['person','second'],'status'=>'Запланирована','plan'=>8];
    $save($owner,'tasks','shared',$shared);
    $save($second,'tasks','shared',array_replace($shared,['assignees'=>['second'],'status'=>'В работе']),1);
    ok(json_decode(one($db,"SELECT assignees FROM tasks WHERE id='shared'")['assignees'],true)===['person','second'],'shared task retains team on designer edit');
    $ownHours=workspace($db,$second)['data']['logs'];
    ok(count($ownHours)===1 && $ownHours[0]['hours']==8 && $ownHours[0]['person']==='second','shared task automatically records hours per designer');
    $person['tabs']=['time'];$save($owner,'people','person',$person,1);
    ok(sessionViewer($db,$cfg,$token)===null,'privilege change revokes session');
    $r=$issue($person['email'],$now+800);$token=$verify($person['email'],$r,$r['delivery'],$now+801);
    ok(sessionViewer($db,$cfg,$token)['tabs']===['time'],'relogin picks up new tabs');
    $person['email']='renamed@example.test';$save($owner,'people','person',$person,2);
    ok(sessionViewer($db,$cfg,$token)===null,'email change revokes session');
    $direct=['task'=>'~'.$pr['id'],'person'=>'second','day'=>'2026-12-11','hours'=>1,'startHour'=>19,'entryType'=>'actual'];
    $save($second,'logs','direct',$direct);
    ok(count(array_filter(workspace($db,$second)['data']['logs'],fn($l)=>$l['id']==='direct'&&$l['projectId']===$pr['id']))===1,'project-only time until 20:00');
    denied(fn()=>$save($second,'logs','toolate',array_replace($direct,['hours'=>2])),400,'20:00 boundary enforced');
    $args=array_replace($project,['assignees'=>['person','second'],'ganttHidden'=>1]);
    $save($owner,'projects',$pr['id'],$args,2);
    denied(fn()=>$save($second,'logs','hidden',array_replace($direct,['day'=>'2026-12-12'])),400,'removed project rejects hours');
    $save($owner,'projects',$pr['id'],array_replace($args,['ganttHidden'=>0]),3);
    $save($second,'logs','back',array_replace($direct,['day'=>'2026-12-12','startHour'=>8]));
    $delegated=$second+['preview'=>true,'signedIn'=>['id'=>'owner','name'=>'Рабочий админ','email'=>$email]];
    $save($delegated,'logs','delegated',array_replace($direct,['day'=>'2026-12-18']));
    ok(one($db,"SELECT recordedBy,person FROM logs WHERE id='delegated'")===['recordedBy'=>'owner','person'=>'second'],'delegated time stored with actual actor and worker');
    denied(fn()=>$save($delegated,'logs','foreign',array_replace($direct,['person'=>'person'])),403,'delegated time restricted to current worker');
    $worker=array_replace($second,['tabs'=>['tasks','projects']]);
    $asWorker=$worker+['preview'=>true,'signedIn'=>['id'=>'owner']];
    $catalog=workspace($db,$worker)['data'];
    ok(in_array('project',array_column($catalog['workChoices']['projects'],'id'),true) && in_array('project',array_column($catalog['projects'],'id'),true),'project tab includes unassigned projects');
    ok(!isset($catalog['workChoices']['projects'][0]['amount']) && !$catalog['deals'],'picker hides CRM and work details');
    $mine=array_replace($shared,['project'=>'project','person'=>'second','assignees'=>['second'],'slot'=>19,'plan'=>1]);
    $save($asWorker,'tasks','own-hour',$mine);
    ok(one($db,"SELECT person,slot FROM tasks WHERE id='own-hour'")===['person'=>'second','slot'=>19],'switched employee creates task at 19:00');
    $save($worker,'tasks','own-first-hour',array_replace($mine,['slot'=>8]));
    denied(fn()=>$save($worker,'tasks','wrong-assignee',array_replace($mine,['assignees'=>['person']])),403,'self-assignment restriction');
    denied(fn()=>$save($worker,'tasks','outside-day',array_replace($mine,['plan'=>2])),400,'scheduled task ends by 20:00');
    $save($asWorker,'projects','new-work-project',$project);
    ok(one($db,"SELECT assignees FROM projects WHERE id='new-work-project'")['assignees']==='["second"]','switched employee creates own project from active deal');
    $save($asWorker,'projects','new-work-project',$project,1);
    denied(fn()=>$save($asWorker,'projects','project',$project,1),403,'project editing limited to own cards');
    denied(fn()=>$save($designer,'projects','no-tab',$project),403,'project tab required');
    denied(fn()=>$save($worker,'projects','bad-link',array_replace($project,['deal'=>'manual'])),400,'deal must match its contact');
    ok(!in_array('task',array_column(workspace($db,$worker)['data']['tasks'],'id'),true),'foreign tasks remain private after self-assignment');
    $cardFields=['company'=>'Studio','contactPerson'=>'Имя','phone'=>'+3800000000','email'=>'studio@example.test','companyUrl'=>'https://example.test','projectUrl'=>'https://example.test/design','notes'=>'Материалы'];
    $customersBefore=workspace($db,$clientsOnly)['data']['clients'];
    $save($asWorker,'projects','standalone',['deal'=>null,'name'=>'SMM','color'=>1,'card'=>$cardFields]);
    $independent=one($db,"SELECT client,deal,card FROM projects WHERE id='standalone'");
    ok($independent['deal']===null && json_decode($independent['card'],true)===$cardFields,'standalone project stores its own full contact card');
    ok(workspace($db,$clientsOnly)['data']['clients']===$customersBefore,'standalone project does not add a customer');
    $save($worker,'tasks','independent-task',array_replace($mine,['project'=>'standalone','slot'=>8,'plan'=>4]));
    denied(fn()=>$save(array_replace($worker,['createProjects'=>0]),'projects','no-create',['deal'=>null,'name'=>'Blocked','color'=>0]),403,'creation checkbox enforced');
    $deleted=['kind'=>'tasks','action'=>'delete','id'=>'independent-task','rev'=>1];
    ok(one($db,"SELECT hours FROM logs WHERE task='independent-task' AND person='second'")['hours']==4,'four hours saved in same transaction as task');
    denied(fn()=>saveRecord($db,$cfg,$designer,$deleted),409,'foreign employee cannot delete task');
    saveRecord($db,$cfg,$asWorker,$deleted);
    $afterDelete=workspace($db,$worker)['data'];
    ok(!in_array('independent-task',array_column($afterDelete['tasks'],'id'),true) && !in_array('independent-task',array_column($afterDelete['projectWork'],'id'),true),'deleted task leaves chart and project report');
    $workCard=array_values(array_filter($afterDelete['projects'],fn($r)=>$r['id']==='standalone'))[0];
    ok($workCard['loggedHours']==0 && !in_array('independent-task',array_column($afterDelete['logs'],'task'),true),'task deletion clears reports and project totals');
    ok(in_array('own-hour',array_column($afterDelete['logs'],'task'),true),'deletion preserves other time');
    $workDone=array_replace($mine,['project'=>'standalone','status'=>'Готово','plan'=>1]);
    $save($worker,'tasks','done-for-report',$workDone);
    $report=workspace($db,$owner)['data'];
    $completed=array_values(array_filter($report['completions'],fn($row)=>$row['project']==='standalone'));
    ok(count($completed)===1 && $completed[0]['person']==='second' && $completed[0]['day']===kyivDay(),'completed standalone project attributed on completion day');
    $save($worker,'tasks','done-for-report',array_replace($workDone,['status'=>'В работе']),1);
    ok(!array_filter(workspace($db,$owner)['data']['completions'],fn($row)=>$row['project']==='standalone'),'reopened task removes same-day completion');
    $save($owner,'people','director',['name'=>'Директор','email'=>'director@example.test','role'=>'Арт-директор','tabs'=>['tasks']]);
    $director=viewer($db,$cfg,'director@example.test');
    ok($director['fullTaskView'],'director defaults to full team view');
    $save($owner,'people','unused-designer',['name'=>'Новый сотрудник','email'=>'new@example.test','role'=>'Дизайнер','tabs'=>['tasks']]);
    $save($owner,'people','chief',['name'=>'Руководитель','email'=>'chief@example.test','role'=>'CEO','tabs'=>['tasks']]);
    $save($owner,'people','sale',['name'=>'Продажи','email'=>'sales@example.test','role'=>'Сейлз-менеджер','tabs'=>['tasks']]);
    $save($owner,'people','super',['name'=>'Администратор','email'=>'super@example.test','role'=>'Дизайнер','tabs'=>['tasks'],'superAdmin'=>1]);
    $group=workspace($db,$director)['data'];
    ok(in_array('unused-designer',$group['ganttCrew'],true) && !array_intersect(['chief','sale','super'],$group['ganttCrew']),'empty designer visible, management and sales excluded');
    $save($owner,'people','director',['name'=>'Директор','email'=>'director@example.test','role'=>'Арт-директор','ganttRoles'=>['Дизайнер']],1);
    $restricted=workspace($db,$director)['data'];
    ok(in_array('unused-designer',$restricted['ganttCrew'],true) && !in_array('person',$restricted['ganttCrew'],true) && !in_array('block',array_column($restricted['logs'],'id'),true),'selected role limits roster and hours');
    ok(workspace($db,viewer($db,$cfg,'new@example.test'))['data']['ganttCrew']===['unused-designer'],'designer sees own schedule');
    $save($owner,'people','second-designer',['name'=>'Ещё дизайнер','email'=>'designer2@example.test','role'=>'Дизайнер','tabs'=>['tasks']]);
    $assignment=array_replace($shared,['person'=>'unused-designer','assignees'=>['unused-designer','second-designer'],'start'=>'2026-12-15','end'=>'2026-12-15','slot'=>9,'plan'=>2]);
    $save($director,'tasks','director-assigned',$assignment);
    $designerView=workspace($db,viewer($db,$cfg,'new@example.test'))['data'];
    ok(in_array('director-assigned',array_column($designerView['tasks'],'id'),true),'designer receives an art director task assigned to two designers');
    $directorPreview=array_replace($director,['preview'=>true]);
    $editHours=array_replace($assignment,['name'=>'SMM','plan'=>4,'slot'=>11]);
    $save($directorPreview,'tasks','director-assigned',$editHours,1);
    $facts=stmt($db,"SELECT hours,startHour FROM logs WHERE task='director-assigned'")->fetchAll();
    ok(count($facts)===2 && array_sum(array_column($facts,'hours'))==8 && array_column($facts,'startHour')===[11,11],'director edit synchronizes each designer exactly once');
    denied(fn()=>$save($directorPreview,'tasks','director-assigned',$assignment,1),409,'stale task edit leaves counted hours untouched');
    saveRecord($db,$cfg,$directorPreview,['kind'=>'tasks','action'=>'delete','id'=>'director-assigned','rev'=>2]);
    ok(!array_filter(workspace($db,$owner)['data']['logs'],fn($row)=>$row['task']==='director-assigned'),'team deletion clears hours for every assignee');
    $save(array_replace($director,['preview'=>true]),'tasks','director-preview',array_replace($assignment,['slot'=>12]));
    denied(fn()=>$save($director,'tasks','hidden-assignee',array_replace($assignment,['assignees'=>['unused-designer','chief']])),403,'task cannot include an excluded teammate');
    denied(fn()=>$save($director,'tasks','wrong-role',array_replace($assignment,['assignees'=>['unused-designer','person']])),403,'restricted roles enforced for delegation');
    denied(fn()=>$save(array_replace($director,['fullTaskView'=>false]),'tasks','own-only',$assignment),403,'own-only director cannot delegate');
    denied(fn()=>$save(viewer($db,$cfg,'new@example.test'),'tasks','peer-assignment',$assignment),403,'designer cannot assign a task to a peer');
    $personal=['scope'=>'personal','accent'=>'#446699','density'=>'compact','home'=>'tasks','gantt'=>'month','rev'=>0];
    $company=['scope'=>'company','name'=>'Проверка','accent'=>'#a13487','sidebar'=>'navy','rev'=>0];
    $prefs=savePreferences($db,$owner,$company);$prefs=savePreferences($db,$second,$personal);
    ok($prefs['company']['name']==='Проверка' && $prefs['personal']['rev']===1 && readPreferences($db,'owner')['personal']['rev']===0,'personal and company preferences persist separately');
    denied(fn()=>savePreferences($db,$second,$company),403,'company branding limited to admins');
    denied(fn()=>savePreferences($db,$second,$personal),409,'concurrent preference update protected');
    $source='Сайт';$tokenKey=channelSettings($db,[],$owner,'POST',['source'=>$source,'action'=>'issue','name'=>'Форма'])['token'];
    ok(acceptIntakeKey($db,[],$source,'Bearer '.$tokenKey) && !acceptIntakeKey($db,[],'Почта','Bearer '.$tokenKey),'API key restricted to its source');
    $meta=channelSettings($db,[],$owner,'GET',[]);
    ok(!str_contains(json_encode($meta),$tokenKey) && !isset($meta['keys'][0]['digest']),'key secret shown once');
    channelSettings($db,[],$owner,'POST',['action'=>'revoke','source'=>$source,'id'=>$meta['keys'][0]['id']]);
    ok(!acceptIntakeKey($db,[],$source,'Bearer '.$tokenKey),'revoked key rejected');
    denied(fn()=>channelSettings($db,[],$second,'GET',[]),403,'designer cannot manage keys');
    stmt($db,'DELETE FROM auth_sessions WHERE token=?',[hash('sha256',$session)]);
    ok(sessionViewer($db,$cfg,$session)===null,'revoked session');
    // Materials access: members only; project URL updates rejected.
    $uploadDir=$dir.'/uploads';
    if (!is_dir($uploadDir)) mkdir($uploadDir,0700,true);
    $objectKey=bin2hex(random_bytes(24));
    file_put_contents($uploadDir.'/'.$objectKey,'secret-bytes');
    $fileId='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    stmt($db,"INSERT INTO project_files(id,project,name,size,created,objectKey) VALUES(?,'project','brief.pdf',12,?,?)",[$fileId,gmdate('Y-m-d\TH:i:s\Z'),$objectKey]);
    $outsider=array_replace($designer,['id'=>'outsider','tabs'=>['projects'],'createProjects'=>1]);
    $_GET=['project'=>'project'];
    denied(function() use($db,$outsider,$dir){ob_start();try{materials($db,$outsider,$dir,'GET');}finally{ob_end_clean();}},403,'outsider cannot list foreign project files');
    $_GET=['project'=>'project','file'=>$fileId];
    denied(function() use($db,$outsider,$dir){ob_start();try{materials($db,$outsider,$dir,'GET');}finally{ob_end_clean();}},403,'outsider cannot download foreign project file');
    $member=array_replace($second,['tabs'=>['projects','tasks']]);
    stmt($db,"UPDATE projects SET assignees=json_array('second') WHERE id='project'");
    $_GET=['project'=>'project'];
    ob_start();materials($db,$member,$dir,'GET');$listed=json_decode(ob_get_clean(),true);
    ok(isset($listed['files']) && is_array($listed['files']) && $listed['files'][0]['id']===$fileId,'project member can list materials');
    $previewMember=$member+['preview'=>true,'signedIn'=>['id'=>'owner','name'=>'O','email'=>$email]];
    $_GET=['project'=>'project','file'=>$fileId];
    denied(function() use($db,$previewMember,$dir){ob_start();try{materials($db,$previewMember,$dir,'POST');}finally{ob_end_clean();}},403,'preview cannot upload project materials');
    $_GET=['project'=>'project'];
    denied(function() use($db,$owner,$dir){ob_start();try{materials($db,$owner,$dir,'POST');}finally{ob_end_clean();}},400,'project materials reject client URL updates');
    $ring=mapRingostatToLead([
        'call_id'=>'rs-1','caller'=>'380501112233','full_num'=>'+380501112233','type'=>'in',
        'status'=>'PROPER','dialog'=>41,'waiting'=>3,'source'=>'google','medium'=>'cpc',
        'campaign'=>'brand','landing'=>'https://zond.agency/','last_page'=>'https://zond.agency/contacts',
        'date'=>'2026-12-03 16:00:00','recording_wav'=>'https://example.test/rec.wav',
    ]);
    ok($ring['source']==='Телефон' && $ring['contact']==='+380501112233' && str_contains($ring['body'],'UTM:'),'ringostat maps call to phone lead');
    ok(mapRingostatToLead(['call_id'=>'out-1','caller'=>'380501112233','type'=>'out'])===null,'ringostat ignores outbound');
    $ringMin=mapRingostatToLead([
        'call_id'=>'rs-min-1','caller'=>'380671112233','type'=>'in','status'=>'PROPER',
        'date'=>'2026-12-08 12:00:00','billsec'=>'42','record_link'=>'https://example.test/min.wav',
    ]);
    ok($ringMin['source']==='Телефон' && $ringMin['contact']==='+380671112233'
        && str_contains($ringMin['body'],'42 сек') && str_contains($ringMin['body'],'example.test/min.wav'),
        'ringostat maps Webhooks 2.0 minimal body (billsec + record_link)');
    $ringClock=mapRingostatToLead([
        'call_id'=>'rs-clock-1','caller'=>'380974923950','type'=>'in','status'=>'ANSWERED',
        'date'=>'2026-12-08 13:26:53','billsec'=>'00:41','waiting'=>'00:13',
        'destination'=>'380503264504','employee'=>'380997424154','scheme'=>'Резервна схема переадресації',
    ]);
    ok(str_contains($ringClock['body'],'41 сек') && str_contains($ringClock['body'],'13 сек')
        && str_contains($ringClock['body'],'Резервна'),'ringostat parses MM:SS durations and scheme');
    denied(function(){mapRingostatToLead(['call_id'=>'ID дзвінка','caller'=>'Номер того хто дзвонить','type'=>'in']);},400,'ringostat rejects literal UI labels as values');
    [$ringDeal,$ringStatus]=receiveLead($db,$ring);
    ok($ringStatus===201 && one($db,'SELECT phone FROM clients WHERE channel_key=?',['Телефон/'.$ring['thread_id']])['phone']==='+380501112233','ringostat lead stores phone');
    $drop=['source'=>'Telegram','event_id'=>'drop-1','thread_id'=>'drop-thread','client'=>'Drop Client','contact'=>'@drop','name'=>'Удаляемый лид'];
    [$dropped]=receiveLead($db,$drop);
    $dropRow=array_values(array_filter(workspace($db,$owner)['data']['deals'],fn($d)=>$d['id']===$dropped['id']))[0];
    $dropRow['stage']='Архив';
    $save($owner,'deals',$dropped['id'],$dropRow,(int)$dropRow['rev']);
    ok(one($db,'SELECT stage FROM deals WHERE id=?',[$dropped['id']])['stage']==='Архив','archive allowed from any stage');
    $dropRev=(int)one($db,'SELECT rev FROM deals WHERE id=?',[$dropped['id']])['rev'];
    saveRecord($db,$cfg,$owner,['kind'=>'deals','action'=>'delete','id'=>$dropped['id'],'rev'=>$dropRev]);
    ok(!one($db,'SELECT id FROM deals WHERE id=?',[$dropped['id']]),'deal hard-deleted');
    ok(!one($db,'SELECT id FROM incoming WHERE deal=?',[$dropped['id']]),'deal incoming removed');
    ok(!one($db,'SELECT id FROM projects WHERE deal=?',[$dropped['id']]),'empty auto-project removed with deal');
    $save($asWorker,'projects','purge-me',['deal'=>null,'name'=>'Удаляемый проект','color'=>2,'card'=>[
        'company'=>'Temp','contactPerson'=>'A','phone'=>'+380111','email'=>'temp@example.test',
        'companyUrl'=>'https://example.test','projectUrl'=>'https://example.test/p','notes'=>'',
    ]]);
    $save($worker,'tasks','purge-task',array_replace($mine,['project'=>'purge-me','slot'=>9,'plan'=>1,'name'=>'Временная']));
    $purgeRev=(int)one($db,"SELECT rev FROM projects WHERE id='purge-me'")['rev'];
    denied(fn()=>saveRecord($db,$cfg,$designer,['kind'=>'projects','action'=>'delete','id'=>'purge-me','rev'=>$purgeRev]),403,'foreign employee cannot delete project');
    denied(fn()=>saveRecord($db,$cfg,$asWorker,['kind'=>'projects','action'=>'delete','id'=>'purge-me','rev'=>$purgeRev]),403,'preview cannot delete project');
    saveRecord($db,$cfg,$worker,['kind'=>'projects','action'=>'delete','id'=>'purge-me','rev'=>$purgeRev]);
    ok(!one($db,"SELECT id FROM projects WHERE id='purge-me'") && !one($db,"SELECT id FROM tasks WHERE id='purge-task'"),'project hard-deleted with tasks');
    $linkedDeal=one($db,"SELECT id,rev FROM deals WHERE id='manual'");
    $linkedProject=one($db,'SELECT id,rev FROM projects WHERE deal=?',[$linkedDeal['id']]);
    ok($linkedProject,'deal-linked project exists before delete');
    saveRecord($db,$cfg,$owner,['kind'=>'projects','action'=>'delete','id'=>$linkedProject['id'],'rev'=>(int)$linkedProject['rev']]);
    ok(!one($db,'SELECT id FROM projects WHERE deal=?',[$linkedDeal['id']]),'deal-linked project deleted');
    $afterWorkspace=workspace($db,$owner)['data'];
    ok(!array_filter($afterWorkspace['projects'],fn($pr)=>$pr['deal']===$linkedDeal['id']),'workspace does not recreate deleted deal project');
    ok(one($db,'SELECT id FROM deals WHERE id=?',[$linkedDeal['id']]),'deal remains after its project is deleted');
    $save($owner,'people','temp-member',['name'=>'Временный','email'=>'temp-member@example.test','role'=>'Дизайнер','tabs'=>['tasks']]);
    $tempRev=(int)one($db,"SELECT rev FROM people WHERE id='temp-member'")['rev'];
    $tempMember=viewer($db,$cfg,'temp-member@example.test');
    denied(fn()=>saveRecord($db,$cfg,$designer,['kind'=>'people','action'=>'delete','id'=>'temp-member','rev'=>$tempRev]),403,'non-admin cannot delete teammate');
    denied(fn()=>saveRecord($db,$cfg,$tempMember,['kind'=>'people','action'=>'delete','id'=>'temp-member','rev'=>$tempRev]),403,'member cannot delete self without admin');
    $superRev=(int)one($db,"SELECT rev FROM people WHERE id='super'")['rev'];
    $superAdmin=viewer($db,$cfg,'super@example.test');
    denied(fn()=>saveRecord($db,$cfg,$superAdmin,['kind'=>'people','action'=>'delete','id'=>'super','rev'=>$superRev]),400,'admin cannot delete own profile');
    saveRecord($db,$cfg,$owner,['kind'=>'people','action'=>'delete','id'=>'temp-member','rev'=>$tempRev]);
    ok(!one($db,"SELECT id FROM people WHERE id='temp-member'"),'teammate hard-deleted');
    denied(function() use($db,$cfg,$dir){
        $t=time()+5000;
        issueCode($db,$cfg,authSecret($dir),'flood@example.test','9.9.9.9',$t);
        for($i=0;$i<6;$i++) issueCode($db,$cfg,authSecret($dir),'flood@example.test','9.9.9.9',$t+120+$i*61);
    },429,'mail rate limit returns 429 instead of fake challenge');
    ok(!smtpReady(['smtp_user'=>'a@b.c','smtp_host'=>'smtp.gmail.com','smtp_port'=>465,'smtp_password'=>'']),'empty smtp password not ready');
    ok(!smtpReady(['smtp_user'=>'a@b.c','smtp_host'=>'smtp.gmail.com','smtp_port'=>465,'smtp_password'=>'local-dev']),'local-dev smtp password rejected');
} finally {
    unset($db);
    if (is_dir($dir.'/uploads')) {
        foreach (glob($dir.'/uploads/*')?:[] as $file) unlink($file);
        rmdir($dir.'/uploads');
    }
    foreach (glob($dir.'/*')?:[] as $file) unlink($file);
    if (is_dir($dir)) rmdir($dir);
}
