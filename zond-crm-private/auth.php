<?php
declare(strict_types=1);
function authSecret(string $dir): string {
    $f=fopen($dir.'/auth.key','c+b');
    if (!$f || !flock($f,LOCK_EX)) throw new RuntimeException('Cannot access private key');
    try {
        $v=stream_get_contents($f);
        if ($v==='') { $v=random_bytes(32); if (fwrite($f,$v)!==32 || !fflush($f)) throw new RuntimeException('Cannot save private key'); }
        if (strlen($v)!==32) throw new RuntimeException('Invalid private key');
        return $v;
    } finally {flock($f,LOCK_UN); fclose($f);}
}
function takeLimit(PDO $db,string $bucket,int $limit,int $window,int $now): bool {
    $r=one($db,'SELECT hits,until_at FROM auth_limits WHERE bucket=?',[$bucket]);
    if (!$r || $r['until_at'] <= $now) {
        stmt($db,'INSERT OR REPLACE INTO auth_limits VALUES(?,?,1)',[$bucket,$now+$window]); return true;
    }
    if ($r['hits'] >= $limit) return false;
    stmt($db,'UPDATE auth_limits SET hits=hits+1 WHERE bucket=?',[$bucket]); return true;
}
function codeHash(string $secret,string $email,string $challenge,string $code): string {
    return hash_hmac('sha256',implode(chr(0),[$email,$challenge,$code]),$secret);
}
function issueCode(PDO $db,array $cfg,string $secret,string $email,string $ip,int $now): array {
    return atomic($db,function() use($db,$cfg,$secret,$email,$ip,$now) {
        stmt($db,'DELETE FROM auth_codes WHERE expires<=?',[$now]);
        stmt($db,'DELETE FROM auth_limits WHERE until_at<=?',[$now]);
        stmt($db,'DELETE FROM auth_sessions WHERE expires<=?',[$now]);
        if (!takeLimit($db,'request-ip:'.hash_hmac('sha256',$ip,$secret),30,900,$now)) fail('Слишком много запросов. Повторите позже.',429);
        $existing=one($db,'SELECT challenge,sent,expires FROM auth_codes WHERE email=?',[$email]);
        // Reuse an active challenge within the cooldown so a third party cannot silently invalidate a fresh code.
        if ($existing && $existing['expires']>$now && $existing['sent']+60>$now) {
            return ['challenge'=>$existing['challenge'],'delivery'=>null,'cooldown'=>true];
        }
        if (!takeLimit($db,'mail:'.hash_hmac('sha256',$email,$secret),6,3600,$now)) fail('Слишком много запросов для этого адреса. Повторите позже.',429);
        $person=viewer($db,$cfg,$email); $challenge=bin2hex(random_bytes(16));
        $code=str_pad((string)random_int(0,999999),6,'0',STR_PAD_LEFT);
        stmt($db,'INSERT OR REPLACE INTO auth_codes VALUES(?,?,?,?,?,?,0)',[$email,$person['id']??null,$challenge,codeHash($secret,$email,$challenge,$code),$now,$now+600]);
        return ['challenge'=>$challenge,'delivery'=>$person?$code:null,'cooldown'=>false];
    });
}
function redeem(PDO $db,array $cfg,string $secret,string $email,string $challenge,string $code,string $ip,int $now): ?string {
    return atomic($db,function() use($db,$cfg,$secret,$email,$challenge,$code,$ip,$now){
        if (!takeLimit($db,'verify-ip:'.hash_hmac('sha256',$ip,$secret),60,900,$now)) fail('Слишком много попыток. Повторите позже.',429);
        $r=one($db,'SELECT * FROM auth_codes WHERE email=? AND challenge=?',[$email,$challenge]);
        if (!$r || $r['expires']<=$now || $r['attempts']>=5) return null;
        stmt($db,'UPDATE auth_codes SET attempts=attempts+1 WHERE email=?',[$email]);
        $p=viewer($db,$cfg,$email);
        if (!$p || $r['subject']!==$p['id'] || !hash_equals($r['digest'],codeHash($secret,$email,$challenge,$code))) return null;
        stmt($db,'DELETE FROM auth_codes WHERE email=?',[$email]);
        $token=bin2hex(random_bytes(32));
        stmt($db,'INSERT INTO auth_sessions VALUES(?,?,?,?)',[hash('sha256',$token),$email,$p['id'],$now+604800]);
        return $token;
    });
}
function sessionViewer(PDO $db,array $cfg,string $token): ?array {
    if (!preg_match('/^[0-9a-f]{64}$/D',$token)) return null;
    $now=time();
    // Occasional cleanup so expired rows do not linger until the next login request.
    if (random_int(1,40)===1) {
        stmt($db,'DELETE FROM auth_sessions WHERE expires<=?',[$now]);
        stmt($db,'DELETE FROM auth_codes WHERE expires<=?',[$now]);
        stmt($db,'DELETE FROM auth_limits WHERE until_at<=?',[$now]);
    }
    $r=one($db,'SELECT email,subject FROM auth_sessions WHERE token=? AND expires>?',[hash('sha256',$token),$now]);
    if (!$r) return null;
    $p=viewer($db,$cfg,$r['email']); return $p && $p['id']===$r['subject'] ? $p : null;
}
function smtpReady(array $cfg): bool {
    $password=trim((string)($cfg['smtp_password']??''));
    if ($password==='' || strcasecmp($password,'local-dev')===0) return false;
    return !empty($cfg['smtp_user']) && !empty($cfg['smtp_host']) && !empty($cfg['smtp_port']);
}
function deliverCode(array $cfg,string $email,string $code): void {
    if (!empty($cfg['local_dev'])) {
        $host=strtolower((string)(parse_url($cfg['origin']??'',PHP_URL_HOST)?:''));
        if (!in_array($host,['localhost','127.0.0.1'],true)) {
            throw new RuntimeException('local_dev is only allowed for localhost origins');
        }
        $dir=__DIR__.'/data';
        if (!is_dir($dir)) mkdir($dir,0700,true);
        file_put_contents($dir.'/last-otp.txt', "$email\t$code\t".gmdate('c')."\n");
        return;
    }
    if (!smtpReady($cfg)) throw new RuntimeException('SMTP is not configured');
    foreach (['Exception','SMTP','PHPMailer'] as $class) require_once __DIR__."/vendor/PHPMailer/src/$class.php";
    $mail=new PHPMailer\PHPMailer\PHPMailer(true);
    $mail->isSMTP();
    $mail->Host=(string)$cfg['smtp_host'];
    $mail->Port=(int)$cfg['smtp_port'];
    $mail->SMTPAuth=true;
    $mail->SMTPSecure=$mail->Port===587
        ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS
        : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS;
    $mail->Username=(string)$cfg['smtp_user'];
    $mail->Password=$cfg['smtp_host']==='smtp.gmail.com'
        ? str_replace(' ','',(string)$cfg['smtp_password'])
        : (string)$cfg['smtp_password'];
    $mail->Timeout=20;
    $mail->CharSet='UTF-8';
    $mail->setFrom((string)$cfg['smtp_user'],'ZOND CRM');
    $mail->addAddress($email);
    $mail->Subject='Код входа в ZOND CRM';
    $mail->Body="Код для входа в ZOND CRM: $code\n\nКод действует 10 минут. Если вы не запрашивали вход, просто пропустите письмо.";
    $mail->send();
}
