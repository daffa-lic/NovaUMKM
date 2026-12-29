<?php

declare(strict_types=1);

define('NOVAUMKM_CONFIG_LOADER', true);
$localConfigFile = __DIR__ . '/config.local.php';
$localConfig = is_file($localConfigFile) ? require $localConfigFile : [];

foreach (['db_name', 'db_user', 'db_password', 'jwt_secret'] as $setting) {
    if (!isset($localConfig[$setting]) || !is_string($localConfig[$setting]) || $localConfig[$setting] === '' ||
        ($setting === 'db_password' && $localConfig[$setting] === '__SET_HOSTING_DB_PASSWORD__')) {
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'data' => null, 'message' => 'Konfigurasi aplikasi belum lengkap.']);
        exit;
    }
}

define('DB_HOST', $localConfig['db_host'] ?? '127.0.0.1');
define('DB_PORT', $localConfig['db_port'] ?? 3306);
define('DB_NAME', $localConfig['db_name']);
define('DB_USER', $localConfig['db_user']);
define('DB_PASS', $localConfig['db_password']);
define('DB_CHARSET', 'utf8mb4');
define('APP_DEBUG', false);
define('CORS_ORIGIN', $localConfig['cors_origin'] ?? '');
define('JWT_SECRET', $localConfig['jwt_secret']);
define('JWT_EXPIRE', 8 * 60 * 60);

define('DEMO_ORIGIN', $localConfig['demo_origin'] ?? '');
define('DEMO_UNTIL', $localConfig['demo_until'] ?? '');
define('DEMO_EMAILS', $localConfig['demo_emails'] ?? []);

unset($localConfig, $localConfigFile, $setting);
