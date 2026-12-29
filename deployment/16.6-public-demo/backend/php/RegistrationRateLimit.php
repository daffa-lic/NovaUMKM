<?php

declare(strict_types=1);

final class RegistrationRateLimit
{
    private static function fingerprint(string $value): string
    {
        return hash_hmac('sha256', $value, JWT_SECRET);
    }

    // One InnoDB row lock serializes quota checks and updates across workers.
    public static function reserve(string $email, string $ip): int
    {
        $pdo = DB::pdo();
        $pdo->beginTransaction();
        try {
            if (!DB::fetchOne("SELECT scope_key FROM registration_email_rate WHERE scope_key='global' FOR UPDATE")) {
                throw new RuntimeException('Registration quota unavailable.');
            }
            $now = (int)DB::fetchOne('SELECT UNIX_TIMESTAMP() AS now_epoch')['now_epoch'];
            $emailKey = self::fingerprint('registration-email:' . $email);
            $ipKey = self::fingerprint('registration-ip:' . $ip);
            $policies = [
                ['global', 86400, 30, 0],
                [$ipKey, 3600, 6, 0],
                [$emailKey, 3600, 3, 60],
            ];
            $updated = [];
            foreach ($policies as [$key, $window, $max, $cooldown]) {
                $row = DB::fetchOne('SELECT hits FROM registration_email_rate WHERE scope_key=?', [$key]);
                $hits = $row ? json_decode($row['hits'], true, 8, JSON_THROW_ON_ERROR) : [];
                if (!is_array($hits) || !array_is_list($hits) ||
                    array_filter($hits, static fn($at) => !is_int($at) || $at < 1)) {
                    throw new RuntimeException('Registration quota data is invalid.');
                }
                $hits = array_values(array_filter($hits, static fn(int $at) => $at > $now - $window));
                $retry = count($hits) >= $max ? min($hits) + $window - $now : 0;
                if ($cooldown && $hits) {
                    $retry = max($retry, max($hits) + $cooldown - $now);
                }
                if ($retry > 0) {
                    $pdo->rollBack();
                    return $retry;
                }
                $hits[] = $now;
                $updated[] = [$key, json_encode($hits, JSON_THROW_ON_ERROR), $now + $window];
            }
            // Expiry and cleanup concern only registration scratch data.
            DB::execute("DELETE FROM registration_email_rate WHERE expires_at<=? AND scope_key<>'global' LIMIT 100", [$now]);
            foreach ($updated as $row) {
                DB::execute('INSERT INTO registration_email_rate(scope_key,hits,expires_at) VALUES(?,?,?)
                    ON DUPLICATE KEY UPDATE hits=VALUES(hits),expires_at=VALUES(expires_at)', $row);
            }
            if (!$pdo->commit()) {
                throw new RuntimeException('Registration quota commit failed.');
            }
            return 0;
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
    }
}
