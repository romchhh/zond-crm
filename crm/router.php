<?php
declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if (preg_match('#^/api/(auth/(request|verify|logout)|preferences|settings|materials|workspace|intake|ringostat)/?$#', $uri)) {
    require __DIR__ . '/api.php';
    return true;
}
if (preg_match('#^/(overview|inbox|deals|clients|projects|tasks|time|team|channels)(/archive)?/?$#', $uri)) {
    header('Content-Type: text/html; charset=utf-8');
    readfile(__DIR__ . '/index.html');
    return true;
}

return false;
