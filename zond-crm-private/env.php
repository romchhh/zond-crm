<?php
declare(strict_types=1);

/** Load KEY=VALUE pairs from a .env file into the process environment. */
function loadEnvFile(string $path): void {
    if (!is_file($path) || !is_readable($path)) return;
    foreach (file($path, FILE_IGNORE_NEW_LINES) ?: [] as $line) {
        $line=trim($line);
        if ($line==='' || str_starts_with($line,'#')) continue;
        if (str_starts_with($line,'export ')) $line=trim(substr($line,7));
        if (!str_contains($line,'=')) continue;
        [$name,$value]=explode('=',$line,2);
        $name=trim($name);
        if ($name==='' || !preg_match('/^[A-Z][A-Z0-9_]*$/',$name)) continue;
        $value=trim($value);
        $quoted=(str_starts_with($value,'"') && str_ends_with($value,'"'))
            || (str_starts_with($value,"'") && str_ends_with($value,"'"));
        if ($quoted) $value=substr($value,1,-1);
        elseif (($hash=strpos($value,' #'))!==false) $value=rtrim(substr($value,0,$hash));
        if (getenv($name)===false) {
            putenv("$name=$value");
            $_ENV[$name]=$value;
        }
    }
}

/** Canonical CRM origin without trailing slash or default ports. */
function normalizeOrigin(string $origin): string {
    $origin=trim($origin);
    if ($origin==='' || !preg_match('#^https?://#i',$origin)) fail('Некорректный ZOND_ORIGIN. Укажите полный URL, например https://crm.zond.agency.',503);
    $parts=parse_url($origin);
    $scheme=strtolower((string)($parts['scheme']??''));
    $host=strtolower((string)($parts['host']??''));
    if ($host==='' || !in_array($scheme,['http','https'],true)) fail('Некорректный ZOND_ORIGIN. Укажите полный URL, например https://crm.zond.agency.',503);
    $port=isset($parts['port']) ? (int)$parts['port'] : null;
    $default=($scheme==='https' && $port===443) || ($scheme==='http' && $port===80);
    $authority=$host.($port && !$default ? ':'.$port : '');
    return $scheme.'://'.$authority;
}

/** Build CRM config overrides from ZOND_* environment variables. */
function envConfig(): array {
    $map=[
        'origin'=>'ZOND_ORIGIN',
        'owner'=>'ZOND_OWNER',
        'smtp_user'=>'ZOND_SMTP_USER',
        'smtp_password'=>'ZOND_SMTP_PASSWORD',
        'smtp_host'=>'ZOND_SMTP_HOST',
        'smtp_port'=>'ZOND_SMTP_PORT',
        'ingest_key'=>'ZOND_INGEST_KEY',
        'local_dev'=>'ZOND_LOCAL_DEV',
    ];
    $out=[];
    foreach ($map as $key=>$env) {
        $raw=$_ENV[$env]??getenv($env);
        if ($raw===false || $raw===null || $raw==='') continue;
        if ($key==='smtp_port') {
            if (!ctype_digit((string)$raw) || (int)$raw<1 || (int)$raw>65535) {
                fail('Некорректный ZOND_SMTP_PORT в .env (ожидается 1–65535).',503);
            }
            $out[$key]=(int)$raw;
            continue;
        }
        if ($key==='local_dev') {
            $out[$key]=in_array(strtolower((string)$raw),['1','true','yes','on'],true);
            continue;
        }
        $out[$key]=(string)$raw;
    }
    return $out;
}
