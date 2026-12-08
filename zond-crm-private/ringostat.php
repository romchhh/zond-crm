<?php
declare(strict_types=1);

/** Read Authorization from CGI/Apache/nginx variants. */
function requestAuthorizationHeader(): string {
    foreach (['HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION'] as $key) {
        $value = trim((string)($_SERVER[$key] ?? ''));
        if ($value !== '') return $value;
    }
    if (function_exists('getallheaders')) {
        foreach (getallheaders() ?: [] as $name => $value) {
            if (strcasecmp((string)$name, 'Authorization') === 0) {
                $value = trim((string)$value);
                if ($value !== '') return $value;
            }
        }
    }
    return '';
}

/** Bearer header or ?token= / ?key= query for Ringostat webhook. */
function acceptPhoneIntakeAuth(PDO $db, array $cfg): bool {
    $header = requestAuthorizationHeader();
    if ($header !== '' && acceptIntakeKey($db, $cfg, 'Телефон', $header)) return true;
    // Ringostat sometimes puts the raw token without the Bearer prefix.
    if ($header !== '' && !str_starts_with(strtolower($header), 'bearer ')
        && acceptIntakeKey($db, $cfg, 'Телефон', 'Bearer '.$header)) return true;
    $token = $_GET['token'] ?? $_GET['key'] ?? '';
    if (!is_string($token) || $token === '' || strlen($token) > 512) return false;
    return acceptIntakeKey($db, $cfg, 'Телефон', 'Bearer '.$token);
}

function normalizePhoneNumber(string $raw): string {
    $raw = trim($raw);
    if ($raw === '') return '';
    $digits = preg_replace('/\D+/', '', $raw) ?? '';
    if ($digits === '') return '';
    if (str_starts_with($digits, '00')) $digits = substr($digits, 2);
    if (strlen($digits) === 10 && str_starts_with($digits, '0')) $digits = '38'.$digits;
    if (strlen($digits) === 9) $digits = '380'.$digits;
    if (strlen($digits) < 7) return '';
    return '+'.$digits;
}

/** Ringostat may send seconds ("41") or clock ("00:41", "0:41"). */
function ringostatSeconds(mixed $value): int {
    if (is_int($value) || is_float($value)) return max(0, (int)$value);
    $raw = trim((string)$value);
    if ($raw === '') return 0;
    if (preg_match('/^\d+$/', $raw)) return (int)$raw;
    if (preg_match('/^(\d+):(\d{2})(?::(\d{2}))?$/', $raw, $m)) {
        if (isset($m[3])) return ((int)$m[1]) * 3600 + ((int)$m[2]) * 60 + (int)$m[3];
        return ((int)$m[1]) * 60 + (int)$m[2];
    }
    return max(0, (int)$raw);
}

function ringostatEventAt(array $v): string {
    if (!empty($v['calldate_timestamp_micros']) && is_numeric($v['calldate_timestamp_micros'])) {
        $sec = (int)floor(((float)$v['calldate_timestamp_micros']) / 1_000_000);
        if ($sec > 0) return gmdate('Y-m-d\TH:i:s\Z', $sec);
    }
    $date = trim((string)($v['date'] ?? ''));
    if (preg_match('/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/', $date)) {
        $date = str_replace('T', ' ', $date);
        $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $date, new DateTimeZone('Europe/Kyiv'));
        if ($dt) return $dt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }
    return gmdate('Y-m-d\TH:i:s\Z');
}

function ringostatPayload(): array {
    $raw = file_get_contents('php://input', false, null, 0, 65537);
    if ($raw === false) $raw = '';
    if (strlen($raw) > 65536) fail('Слишком большой запрос.', 413);
    $raw = trim($raw);
    if ($raw === '') {
        // Some Ringostat setups POST as form fields.
        if (!empty($_POST) && is_array($_POST)) return $_POST;
        fail('Нужен JSON-объект.');
    }
    $v = json_decode($raw, true);
    if (is_array($v)) return $v;
    $form = [];
    parse_str($raw, $form);
    if (is_array($form) && $form !== []) return $form;
    fail('Нужен JSON-объект.');
}

/**
 * Map Ringostat Webhooks 2.0 JSON → intake payload for source «Телефон».
 * Canonical body (Ringostat → CRM): call_id, caller, type, status, date, billsec, record_link.
 * Returns null for ignored events (outgoing).
 */
function mapRingostatToLead(array $v): ?array {
    $typeRaw = trim((string)($v['type'] ?? $v['call_type'] ?? 'in'));
    $type = strtolower($typeRaw);
    // Ukrainian / verbose labels from Ringostat UI variables
    if (preg_match('/^(out|outgoing|outbound|вих)/ui', $typeRaw)) return null;
    if (in_array($type, ['out', 'outgoing', 'outbound'], true)) return null;

    $callId = trim((string)($v['call_id'] ?? $v['record'] ?? $v['uniqueid'] ?? $v['unique_id'] ?? $v['cdr_id'] ?? ''));
    if ($callId === '' || preg_match('/^(id\s*дзвінка|call\s*id)$/ui', $callId)) {
        fail('Ringostat: укажите call_id (выберите переменную, не текстовую подпись).');
    }

    $caller = normalizePhoneNumber((string)($v['full_num'] ?? $v['caller'] ?? $v['src'] ?? $v['number_call'] ?? ''));
    if ($caller === '' || $caller === '+') {
        fail('Ringostat: укажите номер caller / full_num (выберите переменную «Номер того хто дзвонить»).');
    }

    $replace = strtolower(trim((string)($v['replace_type'] ?? $v['insertion_type'] ?? '')));
    $status = strtoupper(trim((string)($v['status'] ?? $v['disposition'] ?? $v['call_status'] ?? '')));
    $dialog = ringostatSeconds($v['dialog'] ?? $v['billsec'] ?? $v['call_duration'] ?? 0);
    $waiting = ringostatSeconds($v['waiting'] ?? $v['call_waiting'] ?? 0);
    $answered = $dialog > 0
        || in_array($status, ['ANSWERED', 'PROPER', 'ANSWER', 'REPEATED'], true)
        || (!empty($v['proper']) && (int)$v['proper'] === 1);

    if ($replace === 'callback') $name = $answered ? 'Callback · отвечен' : 'Callback · пропущен';
    elseif ($answered) $name = 'Входящий звонок';
    else $name = 'Пропущенный звонок';

    $lines = [];
    $lines[] = $answered ? 'Статус: отвечен' : 'Статус: пропущен'.($status !== '' ? " ($status)" : '');
    if ($dialog > 0) $lines[] = 'Разговор: '.$dialog.' сек';
    if ($waiting > 0) $lines[] = 'Ожидание: '.$waiting.' сек';
    $dst = trim((string)($v['destination'] ?? $v['callee'] ?? $v['dst'] ?? ''));
    if ($dst !== '') $lines[] = 'На номер: '.$dst;
    $employee = trim((string)($v['employee_fio'] ?? $v['employee'] ?? $v['manager'] ?? ''));
    if ($employee !== '') $lines[] = 'Менеджер: '.$employee;
    $department = trim((string)($v['department'] ?? ''));
    if ($department !== '') $lines[] = 'Отдел: '.$department;
    $scheme = trim((string)($v['scheme'] ?? $v['pool_name'] ?? ''));
    if ($scheme !== '') $lines[] = 'Схема / пул: '.$scheme;
    if ($replace !== '') $lines[] = 'Тип подмены: '.$replace;

    $utm = array_filter([
        'source' => trim((string)($v['source'] ?? '')),
        'medium' => trim((string)($v['medium'] ?? '')),
        'campaign' => trim((string)($v['campaign'] ?? '')),
        'content' => trim((string)($v['content'] ?? '')),
        'term' => trim((string)($v['term'] ?? '')),
    ], fn($x) => $x !== '');
    if ($utm) {
        $parts = [];
        foreach ($utm as $k => $val) $parts[] = $k.'='.$val;
        $lines[] = 'UTM: '.implode(' · ', $parts);
    }
    $landing = trim((string)($v['landing'] ?? ''));
    if ($landing !== '') $lines[] = 'Лендинг: '.$landing;
    $last = trim((string)($v['last_page'] ?? $v['custom'] ?? ''));
    if ($last !== '') $lines[] = 'Последняя страница: '.$last;
    $referrer = trim((string)($v['referrer'] ?? ''));
    if ($referrer !== '') $lines[] = 'Referrer: '.$referrer;
    $record = trim((string)($v['recording_wav'] ?? $v['record_link'] ?? ''));
    if ($record !== '') $lines[] = 'Запись: '.$record;
    $card = trim((string)($v['call_card'] ?? ''));
    if ($card !== '') $lines[] = 'Карточка Ringostat: '.$card;

    return [
        'source' => 'Телефон',
        'event_id' => $callId,
        'thread_id' => 'phone:'.$caller,
        'client' => $caller,
        'contact' => $caller,
        'name' => mb_substr($name, 0, 160),
        'body' => mb_substr(implode("\n", $lines), 0, 16000),
        'at' => ringostatEventAt($v),
    ];
}

function receiveRingostat(PDO $db, array $payload): array {
    $lead = mapRingostatToLead($payload);
    if ($lead === null) return [['ok' => true, 'ignored' => 'outbound'], 200];
    return receiveLead($db, $lead);
}

function logRingostat(string $line): void {
    $dir = __DIR__.'/data';
    if (!is_dir($dir)) return;
    @file_put_contents($dir.'/ringostat.log', gmdate('c').' '.$line."\n", FILE_APPEND | LOCK_EX);
}
