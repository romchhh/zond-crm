<?php
declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if (preg_match('#^/api/(auth/(request|verify|logout)|preferences|settings|materials|workspace|intake)/?$#', $uri)) {
    require __DIR__ . '/api.php';
    return true;
}

return false;
