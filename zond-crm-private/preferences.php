<?php
declare(strict_types=1);
function readPreferences(PDO $db,string $user):array{
    $preferences=['personal'=>['accent'=>'','density'=>'comfortable','home'=>'','gantt'=>'day','rev'=>0],
        'company'=>['name'=>'ZOND Agency','accent'=>'#fb713e','sidebar'=>'graphite','rev'=>0]];
    foreach(stmt($db,"SELECT scope,value,rev FROM ui_preferences WHERE scope IN ('company',?)",['user/'.$user])->fetchAll() as $row){
        $key=$row['scope']==='company'?'company':'personal';
        $preferences[$key]=array_replace($preferences[$key],json_decode($row['value'],true,512,JSON_THROW_ON_ERROR),['rev'=>(int)$row['rev']]);
    }
    return $preferences;
}
function savePreferences(PDO $db,array $me,array $v):array {
    $scope=$v['scope']??null;$accent=$v['accent']??null;$rev=$v['rev']??null;
    if(!in_array($scope,['personal','company'],true)||!is_int($rev)||$rev<0||!is_string($accent)||(!preg_match('/^#[0-9a-f]{6}$/iD',$accent)&&!($scope==='personal'&&$accent==='')))fail('Проверьте настройки.');
    if($scope==='company'){
        if(!($me['owner']||($me['superAdmin']??false)))fail('Настройки компании доступны суперадмину.',403);
        $name=textField($v,'name',100,true);$sidebar=$v['sidebar']??null;
        if(!in_array($sidebar,['graphite','navy','forest'],true))fail('Выберите цвет меню.');
        $id='company';$values=compact('name','accent','sidebar');
    }else{
        $id='user/'.$me['id'];$density=$v['density']??null;$home=$v['home']??null;$gantt=$v['gantt']??null;
        if(!in_array($density,['comfortable','compact'],true)||!in_array($gantt,['month','day'],true))fail('Проверьте настройки интерфейса.');
        if($home!==''&&!in_array($home,$me['tabs'],true))fail('У вас нет доступа к этому разделу.',403);
        $values=compact('accent','density','home','gantt');
    }
    $s=json_encode($values,JSON_THROW_ON_ERROR);
    $r=$rev?stmt($db,'UPDATE ui_preferences SET value=?,rev=rev+1 WHERE scope=? AND rev=?',[$s,$id,$rev]):
        stmt($db,'INSERT INTO ui_preferences(scope,value) VALUES(?,?) ON CONFLICT(scope) DO NOTHING',[$id,$s]);
    if(!$r->rowCount())fail('Настройки изменились в другой сессии. Закройте настройки и откройте их снова.',409);
    return readPreferences($db,$me['id']);
}
