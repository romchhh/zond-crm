<?php
declare(strict_types=1);
const TABS = ['overview','inbox','deals','clients','projects','tasks','time','team','channels'];
const TABLES = ['people','clients','deals','projects','tasks','logs'];
class HttpError extends RuntimeException {}
function fail(string $message, int $status=400): never { throw new HttpError($message,$status); }
function stmt(PDO $db,string $sql,array $args=[]): PDOStatement {
    $q=$db->prepare($sql);
    foreach (array_values($args) as $i=>$value) {
        $q->bindValue($i+1,$value,is_int($value)?PDO::PARAM_INT:($value===null?PDO::PARAM_NULL:PDO::PARAM_STR));
    }
    $q->execute(); return $q;
}
function one(PDO $db,string $sql,array $args=[]): ?array {
    return stmt($db,$sql,$args)->fetch() ?: null;
}
function atomic(PDO $db,callable $fn): mixed {
    $db->exec('BEGIN IMMEDIATE');
    try { $value=$fn(); $db->exec('COMMIT'); return $value; }
    catch (Throwable $e) { $db->exec('ROLLBACK'); throw $e; }
}
function connectDb(string $dir): PDO {
    umask(0077);
    if (!is_dir($dir) && !mkdir($dir,0700,true) && !is_dir($dir)) throw new RuntimeException('Private data directory unavailable');
    $db=new PDO('sqlite:'.$dir.'/crm.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
    $files=glob(__DIR__.'/migrations/*.sql'); sort($files);
    $done=(int)$db->query('PRAGMA user_version')->fetchColumn();
    if ($done<count($files)) atomic($db,function() use($db,$files){
        $done=(int)$db->query('PRAGMA user_version')->fetchColumn();
        foreach (array_slice($files,$done) as $file) {
            $db->exec(file_get_contents($file));
            $db->exec('PRAGMA user_version='.(++$done));
        }
    });
    return $db;
}
function ganttRoleMatches(string $rule,string $role): bool {
    static $patterns;
    $patterns ??= json_decode(file_get_contents(__DIR__.'/gantt-roles.json'),true,512,JSON_THROW_ON_ERROR);
    return preg_match('~'.$patterns[$rule].'~iu',str_replace(['‑','–','—'],'-',trim($role)))===1;
}
function viewer(PDO $db,array $cfg,string $email): ?array {
    if ($email===$cfg['owner']) return ['id'=>'owner','email'=>$email,'owner'=>true,'role'=>'Владелец','name'=>'ZOND Agency','tabs'=>TABS];
    $p=one($db,'SELECT id,name,email,role,tabs,superAdmin,fullTaskView,createProjects FROM people WHERE email=?',[$email]);
    if (!$p) return null;
    $tabs=$p['tabs']===null ? match(ganttRoleMatches('director',$p['role'])?'Арт-директор':$p['role']){
        'Дизайнер','Арт-директор'=>['projects','tasks','time'],
        'Сейлз-менеджер'=>['inbox','deals','clients'],default=>[]}
        : json_decode($p['tabs'],true);
    $p['superAdmin']=(bool)$p['superAdmin'];
    $p['fullTaskView']=(bool)$p['fullTaskView'];
    if ($p['superAdmin']) $tabs=TABS;
    $p['tabs']=array_values(array_intersect(TABS,is_array($tabs)?$tabs:[])); $p['owner']=false;
    return $p;
}
function projectCatalog(): array {
    static $queries;
    return $queries ??= json_decode(file_get_contents(__DIR__.'/project-catalog.json'),true,512,JSON_THROW_ON_ERROR);
}
function kyivDay(): string {return (new DateTimeImmutable('now',new DateTimeZone('Europe/Kyiv')))->format('Y-m-d');}
function textField(array $v,string $k,int $limit,bool $required=false): string {
    $value=$v[$k]??null;
    if (!is_string($value)) fail("Проверьте поле «$k».");
    $value=trim($value);
    if (($required && $value==='') || strlen($value)>$limit*4 || preg_match_all('/./us',$value)>$limit) fail("Проверьте поле «$k».");
    return $value;
}
function checkWebLink(string $url): void {
    $parts=parse_url($url);
    if (!filter_var($url,FILTER_VALIDATE_URL) || !in_array($parts['scheme']??'',['https','http'],true) || isset($parts['user']) || isset($parts['pass'])) fail('Введите ссылку http:// или https://.');
}
function emailField(array $v): string {
    $email=strtolower(textField($v,'email',254,true));
    if (!filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Введите корректный email.'); return $email;
}
function apiPayload(): array {
    $raw=file_get_contents('php://input',false,null,0,65537);
    if (strlen($raw)>65536) fail('Слишком большой запрос.',413);
    $v=json_decode($raw,true);
    if (!is_array($v)) fail('Нужен JSON-объект.');
    return $v;
}
