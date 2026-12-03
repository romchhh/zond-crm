<?php
declare(strict_types=1);
function canAccessProjectMaterials(PDO $db,array $me,array $card): bool {
    if ($me['owner']||($me['superAdmin']??false)) return true;
    if (($me['createProjects']??1) && ($card['createdBy']??null)===$me['id']) return true;
    return (bool)one($db,'SELECT 1 FROM work_project_members WHERE project=? AND person=?',[$card['id']??'',$me['id']]);
}
function materials(PDO $db,array $me,string $dir,string $method):void {
    if (!empty($me['preview'])) {$me['owner']=false;$me['superAdmin']=false;}
    $p=permissions($me); $project=isset($_GET['project']);
    if ($project ? !isset($p['tabs']['projects']) : (!$p['crm'] && !isset($p['tabs']['clients']))) fail('Нет доступа к материалам.',403);
    if (!empty($me['preview']) && !$project && $method!=='GET') fail('Недостаточно прав.',403);
    $parent=$project?'project':'client';$table=$project?'project_files':'client_files';
    $client=relatedId($_GET[$parent]??null);$file=$_GET['file']??null;
    if ($file!==null && (!is_string($file)||!preg_match('/^[0-9a-f-]{36}$/iD',$file))) fail('Неверный идентификатор файла.');
    $card=$project
        ? one($db,'SELECT p.id,COALESCE(c.projectUrl,\'\') AS projectUrl,p.createdBy,p.client,p.deal FROM projects p LEFT JOIN clients c ON c.id=p.client WHERE p.id=?',[$client])
        : one($db,'SELECT projectUrl FROM clients WHERE projectContact=0 AND id=?'.($p['crm']?'':' AND id IN (SELECT id FROM directory_clients)'),[$client]);
    if (!$card) fail('Клиент не найден.',404);
    if ($project && !canAccessProjectMaterials($db,$me,$card)) fail('Недостаточно прав.',403);
    // Preview mode is read-only for project materials; members may upload/download their project files.
    if ($project && $method!=='GET' && !empty($me['preview'])) fail('Недостаточно прав.',403);
    if ($file===null && $method==='GET') {
        $files=stmt($db,"SELECT id,name,size,created FROM $table WHERE $parent=? ORDER BY created DESC,id",[$client])->fetchAll();
        if ($project && $card['deal'] && ($p['crm']||isset($p['tabs']['clients']))) {
            $extra=stmt($db,'SELECT id,name,size,created,client FROM client_files WHERE client=?'.($p['crm']?'':' AND client IN (SELECT id FROM directory_clients)').' ORDER BY created DESC',[$card['client']])->fetchAll();
            $files=array_merge($files,$extra);
        }
        respond(['projectUrl'=>$card['projectUrl'],'files'=>$files]);return;
    }
    if ($file===null) {
        if ($project) fail('Ссылка на проект меняется в карточке клиента.',400);
        $b=apiPayload();$url=textField($b,'url',2048);
        if ($url!=='') checkWebLink($url);
        if (!is_string($b['previous']??null)) fail('Проверьте ссылку.');
        $q=stmt($db,'UPDATE clients SET rev=rev+CASE WHEN projectUrl=? THEN 0 ELSE 1 END, projectUrl=? WHERE id=? AND (projectUrl=? OR projectUrl=?)',[$url,$url,$client,$b['previous'],$url]);
        if (!$q->rowCount()) fail('Ссылка была изменена. Откройте карточку заново.',409);
        respond(['ok'=>true]);return;
    }
    $folder=$dir.'/uploads';
    $prior=one($db,"SELECT name,size,objectKey FROM $table WHERE id=? AND $parent=?",[$file,$client]);
    if ($method==='GET') {
        if (!$prior) fail('Файл не найден.',404);
        if (!preg_match('/^[0-9a-f]{48}$/D',$prior['objectKey'])) fail('Файл недоступен.',404);
        $path=$folder.'/'.$prior['objectKey'];if(!is_file($path))fail('Файл недоступен.',404);
        header('Content-Type: application/octet-stream');header('Content-Security-Policy: sandbox');
        header("Content-Disposition: attachment; filename=\"download\"; filename*=UTF-8''".rawurlencode($prior['name']));
        header('Content-Length: '.$prior['size']);readfile($path);return;
    }
    $name=rawurldecode($_SERVER['HTTP_X_FILE_NAME']??'');
    $header=$_SERVER['HTTP_X_FILE_SIZE']??'';
    if (!preg_match('/^\d{1,12}$/D',$header) || (int)$header>50*1024*1024) fail('Максимальный размер файла — 50 МБ.',413);
    $size=(int)$header;
    if (!trim($name) || !preg_match('//u',$name) || preg_match('~[\x00-\x1f\x7f/\\\\]~',$name) || preg_match_all('/./us',$name)>255) fail('Неверное имя файла.');
    if ($prior) {
        if ($prior['name']!==$name || $prior['size']!==$size) fail('Файл уже существует.',409);
        respond(['ok'=>true]);return;
    }
    if (!is_dir($folder) && !mkdir($folder,0700) && !is_dir($folder)) throw new RuntimeException('Upload directory unavailable');
    $key=bin2hex(random_bytes(24));$path=$folder.'/'.$key;
    $fp=fopen($path,'xb');if(!$fp) throw new RuntimeException('Upload unavailable');
    try {
        $in=fopen('php://input','rb');
        try {$written=stream_copy_to_stream($in,$fp,$size+1);}
        finally {fclose($in);fclose($fp);}
        if ($written!==$size) fail('Размер переданного файла не совпал. Повторите загрузку.');
        $q=stmt($db,"INSERT INTO $table(id,$parent,name,size,created,objectKey) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",[$file,$client,$name,$size,gmdate('Y-m-d\TH:i:s\Z'),$key]);
        if (!$q->rowCount()) {
            unlink($path);
            if (!one($db,"SELECT id FROM $table WHERE id=? AND $parent=? AND name=? AND size=?",[$file,$client,$name,$size])) fail('Файл уже существует.',409);
        }
        respond(['ok'=>true],201);
    }catch(Throwable $e){if(is_file($path))unlink($path);throw $e;}
}
