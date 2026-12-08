<?php
declare(strict_types=1);
ini_set('display_errors','0');
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: private, no-store, max-age=0');
header('X-Content-Type-Options: nosniff'); header('Vary: Cookie');
$private=dirname(__DIR__).'/zond-crm-private';
function respond(array $r,int $status=200): void {http_response_code($status);echo json_encode($r,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);}
try {
    require $private.'/backend.php';require $private.'/env.php';require $private.'/auth.php';require $private.'/workspace.php';require $private.'/intake.php';require $private.'/ringostat.php';require $private.'/materials.php';require $private.'/channel-settings.php';
    loadEnvFile($private.'/.env');
    $cfg=require $private.'/settings.defaults.php';
    $cfg=array_replace($cfg,envConfig());
    if (is_file($private.'/settings.local.php')) $cfg=array_replace($cfg,require $private.'/settings.local.php');
    $cfg['owner']=strtolower(trim($cfg['owner']));
    $cfg['origin']=normalizeOrigin((string)$cfg['origin']);
    $path=rtrim(parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH)??'','/');
    $method=$_SERVER['REQUEST_METHOD'];$origin=$cfg['origin'];$host=parse_url($origin,PHP_URL_HOST);
    $secure=str_starts_with($origin,'https://');
    if (!$secure && !in_array($host,['localhost','127.0.0.1'],true)) fail('Для входа требуется HTTPS.',503);
    if (!empty($cfg['local_dev']) && !in_array(strtolower((string)$host),['localhost','127.0.0.1'],true)) {
        fail('local_dev разрешён только на localhost. Отключите его в .env / settings.local.php.',503);
    }
    $requestHost=strtolower((string)($_SERVER['HTTP_HOST']??''));
    $expectedPort=parse_url($origin,PHP_URL_PORT);
    $expectedHost=strtolower((string)$host).($expectedPort?':'.$expectedPort:'');
    if ($requestHost!==$expectedHost && $requestHost!==strtolower((string)$host)) fail('Некорректный домен.',403);
    if ($secure && (empty($_SERVER['HTTPS']) || strtolower((string)$_SERVER['HTTPS'])==='off')) fail('Откройте CRM по HTTPS.',403);
    $allowed=['/api/auth/request'=>'POST','/api/auth/verify'=>'POST','/api/auth/logout'=>'POST','/api/preferences'=>'POST','/api/settings'=>'GET POST','/api/materials'=>'GET POST','/api/workspace'=>'GET POST','/api/intake'=>'POST','/api/ringostat'=>'POST'];
    if (!isset($allowed[$path])) fail('Страница не найдена.',404);
    if (!in_array($method,explode(' ',$allowed[$path]),true)) fail('Метод не поддерживается.',405);
    $publicIntake=in_array($path,['/api/intake','/api/ringostat'],true);
    if ($method==='POST' && !$publicIntake && ($_SERVER['HTTP_ORIGIN']??'')!==$origin) fail('Неверный источник запроса.',403);
    $dir=$private.'/data'; $db=connectDb($dir);
    require $private.'/initialize-workspace.php';
    initializeWorkspace($db);
    $cookie=$secure?'__Host-zondcrm':'zondcrm';$token=$_COOKIE[$cookie]??'';
    $options=['path'=>'/','secure'=>$secure,'httponly'=>true,'samesite'=>'Lax'];
    $now=time(); $ip=(string)($_SERVER['REMOTE_ADDR']??'');
    if ($path==='/api/auth/request') {
        if (empty($cfg['local_dev']) && !smtpReady($cfg)) fail('Отправка кодов ещё не настроена. Укажите SMTP-пароль в .env (ZOND_SMTP_PASSWORD) или settings.local.php.',503);
        $email=emailField(apiPayload());$issued=issueCode($db,$cfg,authSecret($dir),$email,$ip,$now);
        respond(['challenge'=>$issued['challenge'],'cooldown'=>!empty($issued['cooldown'])],202);
        if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
        if ($issued['delivery']!==null) {
            try {deliverCode($cfg,$email,$issued['delivery']);}
            catch(Throwable $e){error_log('ZOND CRM: OTP delivery failed: '.$e->getMessage());}
        }
    } elseif ($path==='/api/auth/verify') {
        $v=apiPayload(); $email=emailField($v);$ch=$v['challenge']??'';$code=$v['code']??'';
        if (!is_string($ch)||!is_string($code)||!preg_match('/^[a-f0-9]{32}$/D',$ch)||!preg_match('/^[0-9]{6}$/D',$code)) fail('Введите шестизначный код из письма.',400);
        $new=redeem($db,$cfg,authSecret($dir),$email,$ch,$code,$ip,$now);
        if (!$new) fail('Код неверный или истёк. Запросите новый код.',401);
        if ($token) stmt($db,'DELETE FROM auth_sessions WHERE token=?',[hash('sha256',$token)]);
        setcookie($cookie,$new,$options+['expires'=>$now+604800]);respond(['ok'=>true]);
    } elseif ($path==='/api/auth/logout') {
        stmt($db,'DELETE FROM auth_sessions WHERE token=?',[hash('sha256',$token)]);
        setcookie($cookie,'',$options+['expires'=>1]);respond(['ok'=>true]);
    } elseif ($path==='/api/intake') {
        $payload=apiPayload();$src=$payload['source']??'';
        if(!is_string($src)||!in_array($src,CHANNELS,true)||!acceptIntakeKey($db,$cfg,$src,$_SERVER['HTTP_AUTHORIZATION']??'')) fail('Нет доступа к каналу.',401);
        takeIntakeLimit($db,$src,$ip,$now);
        if (($_GET['check']??'')==='1') {respond(['ok'=>true,'source'=>$src]);return;}
        [$out,$status]=receiveLead($db,$payload);respond($out,$status);
    } elseif ($path==='/api/ringostat') {
        if (!acceptPhoneIntakeAuth($db,$cfg)) {
            logRingostat('401 ip='.$ip.' auth='.(requestAuthorizationHeader()!==''?'yes':'no').' q='.(isset($_GET['token'])||isset($_GET['key'])?'yes':'no'));
            fail('Нет доступа к каналу.',401);
        }
        takeIntakeLimit($db,'Телефон',$ip,$now);
        if (($_GET['check']??'')==='1') {respond(['ok'=>true,'source'=>'Телефон','adapter'=>'ringostat']);return;}
        $payload=ringostatPayload();
        [$out,$status]=receiveRingostat($db,$payload);
        $cid=is_string($payload['call_id']??null)?(string)$payload['call_id']:'';
        logRingostat($status.' call_id='.substr($cid,0,80).' ignored='.(($out['ignored']??'')?:'-'));
        respond($out,$status);
    } else {
        $me=sessionViewer($db,$cfg,$token); if (!$me) fail('Войдите по email.',401);
        if ($path==='/api/preferences') {if(!empty($_GET['viewAs'])) fail('Меняйте настройки в собственном профиле.',403);respond(savePreferences($db,$me,apiPayload()));return;}
        if ($path==='/api/settings') {respond(channelSettings($db,$cfg,$me,$method,$method==='POST'?apiPayload():[]));return;}
        if (in_array($path,['/api/workspace','/api/materials'],true) && !empty($_GET['viewAs'])) {
            if (!($me['owner']||$me['superAdmin'])) fail('Предпросмотр доступен суперадмину.',403);
            $member=one($db,'SELECT email FROM people WHERE id=?',[relatedId($_GET['viewAs'])]);
            if (!$member) fail('Сотрудник не найден.',404);
            $actor=$me;$me=viewer($db,$cfg,$member['email']);$me['preview']=true;
            $me['signedIn']=['id'=>$actor['id'],'name'=>$actor['name'],'email'=>$actor['email']];
        }
        if ($path==='/api/materials') {materials($db,$me,$dir,$method);return;}
        respond($method==='GET'?workspace($db,$me):saveRecord($db,$cfg,$me,apiPayload()));
    }
} catch(HttpError $e){respond(['error'=>$e->getMessage()],$e->getCode());}
catch(Throwable $e){error_log('ZOND CRM: backend error '.get_class($e).' at '.basename($e->getFile()).':'.$e->getLine());respond(['error'=>'Сервис временно недоступен. Проверьте настройки хостинга.'],503);}
