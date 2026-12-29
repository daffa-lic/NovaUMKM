<?php
declare(strict_types=1);

final class Notifications {
    private const ROUTES = [
        'welcome-email' => 'NOVAUMKM_WEBHOOK_WELCOME_TOKEN',
        'employee-invitation' => 'NOVAUMKM_WEBHOOK_INVITATION_TOKEN',
        'evaluation-result' => 'NOVAUMKM_WEBHOOK_RESULT_TOKEN'
    ];

    private static function config(string $key): string {
        $environment = getenv($key);
        if ($environment !== false) return trim($environment);

        static $local = [];
        $filename = (str_starts_with($key, 'NOVAUMKM_WELCOME_LOCAL_') ||
            str_starts_with($key, 'NOVAUMKM_EVALUATION_RESULT_') ||
            str_starts_with($key, 'NOVAUMKM_EMPLOYEE_INVITATION_') ||
            $key === 'NOVAUMKM_REMINDER_TEST_OWNER_ID' ||
            in_array($key, ['NOVAUMKM_NOTIFICATIONS_ENABLED', 'NOVAUMKM_WEBHOOK_BASE_URL'], true))
            ? '.env.notifications.local' : '.env.notifications';
        if (!isset($local[$filename])) {
            $file = dirname(__DIR__, 2) . '/' . $filename;
            $local[$filename] = is_readable($file) ? (@parse_ini_file($file, false, INI_SCANNER_RAW) ?: []) : [];
        }
        return trim((string)($local[$filename][$key] ?? ''));
    }

    public static function enabled(): bool {
        return self::config('NOVAUMKM_NOTIFICATIONS_ENABLED') === '1';
    }

    public static function localWelcomeEnabled(): bool {
        return self::config('NOVAUMKM_WELCOME_LOCAL_ENABLED') === '1';
    }

    public static function evaluationResultEnabled(): bool {
        return self::config('NOVAUMKM_EVALUATION_RESULT_ENABLED') === '1';
    }

    public static function employeeInvitationEnabled(): bool {
        return self::config('NOVAUMKM_EMPLOYEE_INVITATION_ENABLED') === '1';
    }

    public static function evaluationRecipientToken(): string {
        return self::token('NOVAUMKM_EVALUATION_RESULT_RECIPIENT_TOKEN');
    }

    public static function evaluationRecipient(int $resultId): ?array {
        return DB::fetchOne(
            "SELECT u.id AS recipient_id,u.email,m.name AS umkm_name,p.period_name,r.status
             FROM evaluation_results r
             JOIN evaluation_periods p ON p.id=r.period_id AND p.umkm_id=r.umkm_id
             JOIN umkms m ON m.id=r.umkm_id AND m.is_active=1
             JOIN users u ON u.id=m.owner_user_id AND u.umkm_id=m.id AND u.is_active=1 AND u.role='owner'
             WHERE r.id=? AND r.status='published' AND r.published_at IS NOT NULL",
            [$resultId]
        ) ?: null;
    }

    public static function localRegistrationRequest(): bool {
        $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
        if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true) ||
            !preg_match('/\A(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?\z/', $host)) return false;
        $origin = strtolower($_SERVER['HTTP_ORIGIN'] ?? '');
        return ($origin === '' || $origin === 'http://' . $host || $origin === 'https://' . $host) &&
            ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') !== 'cross-site';
    }

    // A shared localhost budget. The private file contains timestamps only.
    public static function reserveLocalRegistration(): ?int {
        return self::reserveLocalBudget('.env.notifications.rate');
    }

    private static function reserveLocalBudget(string $filename): ?int {
        $handle = @fopen(dirname(__DIR__, 2) . '/' . $filename, 'c+');
        if (!$handle) return null;
        try {
            if (!flock($handle, LOCK_EX)) return null;
            $now = time();
            $raw = stream_get_contents($handle, 4096);
            $entries = $raw === '' ? [] : json_decode($raw ?: 'null', true);
            if (!is_array($entries) || !array_is_list($entries) ||
                array_filter($entries, static fn($at): bool => !is_int($at) || $at < 1)) return null;
            $entries = array_values(array_filter($entries, static fn(int $at): bool => $at > $now - 86400));
            $recent = array_values(array_filter($entries, static fn(int $at): bool => $at > $now - 600));
            if (count($entries) >= 30) return max(1, $entries[0] + 86400 - $now);
            if (count($recent) >= 6) return max(1, $recent[0] + 600 - $now);
            $entries[] = $now;
            $updated = json_encode($entries);
            if (!rewind($handle) || !ftruncate($handle, 0) ||
                fwrite($handle, $updated) !== strlen($updated) || !fflush($handle)) return null;
            return 0;
        } finally {
            fclose($handle);
        }
    }

    private static function token(string $key): string {
        $value = self::config($key);
        return preg_match('/\A[A-Za-z0-9_-]{43,128}\z/', $value) ? $value : '';
    }

    public static function reminderToken(): string {
        return self::token('NOVAUMKM_REMINDER_SERVICE_TOKEN');
    }

    public static function pendingReminders(?DateTimeImmutable $now = null): ?array {
        $jakarta = new DateTimeZone('Asia/Jakarta');
        $monthStart = ($now ?? new DateTimeImmutable('now', $jakarta))->setTimezone($jakarta)
            ->modify('first day of this month')->setTime(0, 0);
        $nextMonth = $monthStart->modify('+1 month');
        $periodMonth = $monthStart->format('Y-m');
        $testOwner = self::config('NOVAUMKM_REMINDER_TEST_OWNER_ID');
        if ($testOwner !== '' && (!preg_match('/\A[1-9][0-9]{0,9}\z/', $testOwner) || (int)$testOwner > 4294967295)) {
            throw new RuntimeException('ID Owner uji reminder tidak valid.');
        }

        // MariaDB stores local timestamps. Attribute a result to its period start, including older periods with no started_at.
        $ownerFilter = $testOwner === '' ? '' : ' AND u.id=?';
        $parameters = [$monthStart->format('Y-m-d H:i:s'), $nextMonth->format('Y-m-d H:i:s')];
        if ($testOwner !== '') $parameters[] = (int)$testOwner;
        $rows = DB::fetchAll(
            "SELECT u.id AS user_id,m.id AS umkm_id,u.email,m.name AS umkm_name,m.sektor,m.lokasi
             FROM umkms m
             JOIN users u ON u.id=m.owner_user_id AND u.umkm_id=m.id AND u.is_active=1 AND u.role='owner'
             WHERE m.is_active=1 AND NOT EXISTS (
                 SELECT 1 FROM evaluation_periods p
                 JOIN evaluation_results r ON r.period_id=p.id AND r.umkm_id=p.umkm_id
                 WHERE p.umkm_id=m.id AND COALESCE(p.started_at,p.created_at)>=?
                   AND COALESCE(p.started_at,p.created_at)<? AND r.status='published' AND r.published_at IS NOT NULL
             )" . $ownerFilter . ' ORDER BY m.id LIMIT 201',
            $parameters
        );
        if (count($rows) > 200) return null;

        $candidates = [];
        foreach ($rows as $row) {
            if (!filter_var($row['email'], FILTER_VALIDATE_EMAIL)) continue;
            $row['user_id'] = (int)$row['user_id'];
            $row['umkm_id'] = (int)$row['umkm_id'];
            $row['period_month'] = $periodMonth;
            $candidates[] = $row;
        }
        return ['period_month' => $periodMonth, 'test_mode' => $testOwner !== '', 'candidates' => $candidates];
    }

    public static function reminderCandidates(): ?array {
        // Match submission_status: the latest period is the current period for a UMKM.
        $jakartaNow = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d H:i:s');
        $rows = DB::fetchAll(
            "SELECT u.id AS user_id, p.id AS period_id, p.period_name, m.name AS umkm_name, u.email
             FROM evaluation_periods p
             JOIN umkms m ON m.id=p.umkm_id AND m.is_active=1
             JOIN users u ON u.umkm_id=m.id AND u.is_active=1 AND u.role IN ('owner','employee')
             WHERE p.status='open' AND (p.started_at IS NULL OR p.started_at<=?)
               AND NOT EXISTS (SELECT 1 FROM evaluation_periods newer WHERE newer.umkm_id=m.id AND newer.id>p.id)
               AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.period_id=p.id AND s.user_id=u.id)
             ORDER BY p.id,u.id LIMIT 201",
            [$jakartaNow]
        );
        if (count($rows) > 200) return null;
        return array_map(static fn(array $row): array => [
            'user_id' => (int)$row['user_id'],
            'period_id' => (int)$row['period_id'],
            'period_name' => $row['period_name'],
            'umkm_name' => $row['umkm_name'],
            'email' => $row['email'],
            'period_status' => 'open',
            'has_submitted' => false
        ], $rows);
    }

    // The caller invokes this only after its business write has committed.
    public static function dispatch(string $route, string $eventKey, callable $payload): string {
        $localWelcome = self::localWelcomeEnabled();
        $baseKey = 'NOVAUMKM_WEBHOOK_BASE_URL';
        if ($route === 'evaluation-result') {
            if (!self::evaluationResultEnabled() || !self::localRegistrationRequest()) return 'disabled';
            $baseKey = 'NOVAUMKM_EVALUATION_RESULT_BASE_URL';
        } elseif ($route === 'employee-invitation') {
            if (!self::employeeInvitationEnabled() || !self::localRegistrationRequest()) return 'disabled';
            $baseKey = 'NOVAUMKM_EMPLOYEE_INVITATION_BASE_URL';
        } elseif ($localWelcome) {
            if ($route !== 'welcome-email' || !self::localRegistrationRequest()) return 'disabled';
            $baseKey = 'NOVAUMKM_WELCOME_LOCAL_BASE_URL';
        } elseif (!self::enabled()) {
            return 'disabled';
        }

        try {
            $base = self::config($baseKey);
            $token = self::token(self::ROUTES[$route]);
            $url = filter_var($base, FILTER_VALIDATE_URL) ? parse_url($base) : false;
            if (!$url || empty($url['host']) || isset($url['user']) || isset($url['pass']) ||
                isset($url['query']) || isset($url['fragment']) ||
                ($url['scheme'] !== 'https' && !($url['scheme'] === 'http' &&
                    in_array(strtolower($url['host']), ['localhost', '127.0.0.1', '[::1]'], true))) ||
                $token === '' || !extension_loaded('curl')) {
                $status = 'configuration_error';
            } else {
                $data = $payload();
                if ($data === null) return 'skipped';
                if ($route === 'employee-invitation') {
                    $budget = self::reserveLocalBudget('.env.notifications.invitation.rate');
                    if ($budget === null) return 'notification_error';
                    if ($budget > 0) return 'rate_limited';
                }
                $body = json_encode($data, JSON_THROW_ON_ERROR);
                $endpoint = rtrim($base, '/') . '/novaumkm/' . $route;
                $status = self::post($route, $endpoint, $token, $body);
                if (in_array($status, ['ledger_unavailable', 'storage_unavailable', 'connection_failed'], true)) {
                    $status = self::post($route, $endpoint, $token, $body);
                }
            }
        } catch (Throwable $e) {
            $status = 'notification_error';
        }

        if (!in_array($status, ['accepted', 'sent', 'duplicate'], true)) {
            error_log('[NovaUMKM notification] ' . $eventKey . ' ' . $status);
        }
        return $status;
    }

    private static function post(string $route, string $url, string $token, string $body): string {
        $response = '';
        $curl = curl_init($url);
        if ($curl === false) return 'connection_failed';
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-NovaUMKM-Webhook-Token: ' . $token],
            CURLOPT_CONNECTTIMEOUT_MS => 400,
            CURLOPT_TIMEOUT_MS => 1500,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROXY => '',
            CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$response): int {
                if (strlen($response) + strlen($chunk) > 4096) return 0;
                $response .= $chunk;
                return strlen($chunk);
            }
        ]);
        try {
            $ok = curl_exec($curl);
            $error = curl_errno($curl);
            $http = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        } finally {
            curl_close($curl);
        }

        if ($error === CURLE_COULDNT_CONNECT || $error === CURLE_COULDNT_RESOLVE_HOST) return 'connection_failed';
        if ($ok === false) return 'delivery_uncertain';
        $status = json_decode($response, true)['status'] ?? '';
        if ($http === 202 && $status === 'accepted' && in_array($route, ['welcome-email', 'evaluation-result', 'employee-invitation'], true)) return $status;
        if ($http === 200 && ($status === 'duplicate' || ($status === 'sent' && $route !== 'welcome-email'))) return $status;
        if ($http === 503 && $status === 'ledger_unavailable') return $status;
        if ($http === 503 && $status === 'storage_unavailable' && $route === 'evaluation-result') return $status;
        if ($http === 400 && $status === 'invalid_payload') return $status;
        if ($http === 401 || $http === 403) return 'authentication_failed';
        if ($http === 404) return 'webhook_unavailable';
        return 'delivery_uncertain';
    }
}
