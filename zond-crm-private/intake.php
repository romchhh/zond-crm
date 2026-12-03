<?php
declare(strict_types=1);
function receiveLead(PDO $db,array $v): array {
    $source=$v['source']??null;
    if (!in_array($source,['Сайт','Telegram','Instagram','Почта','Телефон'],true)) fail('Неизвестный источник.');
    $event=$source.'/'.textField($v,'event_id',240,true);
    $thread=isset($v['thread_id'])?$source.'/'.textField($v,'thread_id',240,true):$event;
    $name=textField($v,'name',160,true);$clientName=textField($v,'client',160,true);
    $contact=textField($v+['contact'=>''],'contact',500);$body=textField($v+['body'=>''],'body',16000);
    $at=$v['at']??gmdate('Y-m-d\TH:i:s\Z');
    if (!is_string($at)||!preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/D',$at)) fail('Проверьте дату события.');
    return atomic($db,function()use($db,$source,$event,$thread,$name,$clientName,$contact,$body,$at){
        if ($prior=one($db,'SELECT deal AS id FROM incoming WHERE id=?',[$event])) return [$prior,200];
        $client=one($db,'SELECT id FROM clients WHERE channel_key=?',[$thread])['id']??null;
        if (!$client) {
            $client=bin2hex(random_bytes(16));
            $phone='';
            if ($contact!=='' && preg_match('/^\+?[\d\s().-]{7,}$/u',$contact) && strlen(preg_replace('/\D+/','',$contact)??'')>=7) {
                $phone=$contact;
            }
            stmt($db,"INSERT INTO clients(id,created,name,contact,notes,channel_key,phone) VALUES(?,?,?,?,'',?,?)",[$client,kyivDay(),$clientName,$contact,$thread,$phone]);
        }
        $deal=one($db,"SELECT id FROM deals WHERE client=? AND stage NOT IN ('В работе','Закрыта','Архив') ORDER BY rowid DESC LIMIT 1",[$client])['id']??null;
        if (!$deal) {
            $deal=bin2hex(random_bytes(16));
            stmt($db,"INSERT INTO deals(id,created,name,client,stage,amount,source,next,follow,contract,external) VALUES(?,?,?,?,'Новый лид',0,?,'','','',?)",[$deal,kyivDay(),$name,$client,$source,$event]);
        }
        stmt($db,projectCatalog()['addFromDeal'],[$deal]);
        stmt($db,'INSERT INTO incoming(id,deal,source,body,at) VALUES(?,?,?,?,?)',[$event,$deal,$source,$body?:$name,$at]);
        return [['id'=>$deal],201];
    });
}
