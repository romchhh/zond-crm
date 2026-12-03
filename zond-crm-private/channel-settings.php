<?php
declare(strict_types=1);
const CHANNELS=['Сайт','Telegram','Instagram','Почта','Телефон'];
function acceptIntakeKey(PDO $db,array $cfg,string $source,string $header):bool {
    if (!preg_match('/^Bearer (\S{1,512})$/D',$header,$m)) return false;
    $channel=one($db,'SELECT enabled FROM intake_channels WHERE source=?',[$source]);
    if ($channel && !$channel['enabled']) return false;
    // Legacy global key: still accepted, but prefer per-channel keys from intake_keys.
    $legacy=strlen($cfg['ingest_key']??'')>=32 && hash_equals($cfg['ingest_key'],$m[1]);
    if ($legacy) return true;
    return stmt($db,'UPDATE intake_keys SET used=? WHERE source=? AND digest=? AND revoked IS NULL',[gmdate('c'),$source,hash('sha256',$m[1])])->rowCount()===1;
}
function takeIntakeLimit(PDO $db,string $source,string $ip,int $now): void {
    $secret=hash('sha256','intake-rate');
    if (!takeLimit($db,'intake-ip:'.hash_hmac('sha256',$ip,$secret),120,900,$now)) fail('Слишком много запросов. Повторите позже.',429);
    if (!takeLimit($db,'intake-src:'.hash_hmac('sha256',$source,$secret),180,900,$now)) fail('Слишком много запросов по каналу. Повторите позже.',429);
}
function channelSettings(PDO $db,array $cfg,array $me,string $method,array $v):array {
    if (!($me['owner']||($me['superAdmin']??false))) fail('Настройки интеграций доступны суперадмину.',403);
    if ($method==='GET') return ['channels'=>$db->query('SELECT * FROM intake_channels')->fetchAll(),
        'keys'=>$db->query('SELECT id,name,source,created,used,revoked FROM intake_keys ORDER BY created DESC')->fetchAll(),
        'activity'=>$db->query('SELECT source,MAX(at) AS lastEvent,COUNT(*) AS total FROM incoming GROUP BY source')->fetchAll(),
        'legacy'=>strlen($cfg['ingest_key']??'')>=32,'privateSite'=>false];
    $source=$v['source']??''; if (!in_array($source,CHANNELS,true)) fail('Выберите канал.');
    $action=$v['action']??'';
    if ($action==='issue'){
        $name=textField($v,'name',80,true);$token='zond_'.bin2hex(random_bytes(32));
        stmt($db,'INSERT INTO intake_keys(id,source,name,digest,created) VALUES(?,?,?,?,?)',[bin2hex(random_bytes(16)),$source,$name,hash('sha256',$token),gmdate('c')]);return ['token'=>$token];
    }
    if($action==='revoke'){
        if (!stmt($db,'UPDATE intake_keys SET revoked=COALESCE(revoked,?) WHERE id=? AND source=?',[gmdate('c'),relatedId($v['id']??null),$source])->rowCount()) fail('Ключ не найден.',404);
        return ['saved'=>true];
    }
    if($action==='channel'){
        $rev=$v['rev']??null;$enabled=$v['enabled']??null;
        if(!is_int($rev)||$rev<0||!in_array($enabled,[0,1],true)) fail('Проверьте параметры канала.');
        $account=textField($v,'account',160);$relay=textField($v,'relay',2048);
        if($relay!==''){
            $url=parse_url($relay);
            if(!$url || ($url['scheme']??'')!=='https'||empty($url['host'])||isset($url['user'])||isset($url['pass'])||isset($url['query'])||isset($url['fragment'])) fail('Укажите HTTPS-адрес приёмника без пароля и параметров.');
        }
        $r=$rev?stmt($db,'UPDATE intake_channels SET enabled=?,account=?,relay=?,rev=rev+1 WHERE source=? AND rev=?',[$enabled,$account,$relay,$source,$rev]):
            stmt($db,'INSERT INTO intake_channels(source,enabled,account,relay) VALUES(?,?,?,?) ON CONFLICT(source) DO NOTHING',[$source,$enabled,$account,$relay]);
        if(!$r->rowCount())fail('Настройки уже изменились. Откройте их заново.',409);
        return ['saved'=>true];
    }
    fail('Проверьте поля настроек.');
}
