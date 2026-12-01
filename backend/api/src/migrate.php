<?php
declare(strict_types=1);

/**
 * Идемпотентные миграции + синхронизация схем блоков из seed/*.json.
 * Данные блока из seed вставляются только если блока ещё нет — правки из админки не затираются.
 * Схема полей блока обновляется при каждом запуске.
 */

function run_migrations(): array
{
    $pdo = db();
    $log = [];

    $pdo->exec('CREATE TABLE IF NOT EXISTS migrations (
        id VARCHAR(64) PRIMARY KEY,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

    $migrations = [
        '001_admins' => 'CREATE TABLE admins (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            login VARCHAR(64) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
        '002_blocks' => 'CREATE TABLE blocks (
            slug VARCHAR(64) PRIMARY KEY,
            title VARCHAR(190) NOT NULL,
            sort INT NOT NULL DEFAULT 0,
            schema_json LONGTEXT NOT NULL,
            data_json LONGTEXT NOT NULL,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            updated_by VARCHAR(64) NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
        '003_requests' => 'CREATE TABLE requests (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            phone VARCHAR(40) NOT NULL,
            company VARCHAR(160) NOT NULL DEFAULT "",
            message TEXT NOT NULL,
            ip VARCHAR(45) NOT NULL DEFAULT "",
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
        '004_throttle' => 'CREATE TABLE throttle (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            bucket VARCHAR(32) NOT NULL,
            ip VARCHAR(45) NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_bucket (bucket, ip, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
    ];

    $done = $pdo->query('SELECT id FROM migrations')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($migrations as $id => $sql) {
        if (in_array($id, $done, true)) {
            continue;
        }
        $pdo->exec($sql);
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute([$id]);
        $log[] = "миграция $id применена";
    }

    // Блоки из seed
    $files = glob(dirname(__DIR__) . '/seed/*.json') ?: [];
    sort($files);
    $exists = $pdo->prepare('SELECT 1 FROM blocks WHERE slug = ?');
    $insert = $pdo->prepare('INSERT INTO blocks (slug, title, sort, schema_json, data_json) VALUES (?,?,?,?,?)');
    $updSchema = $pdo->prepare('UPDATE blocks SET title = ?, sort = ?, schema_json = ? WHERE slug = ?');
    foreach ($files as $file) {
        $seed = json_decode((string)file_get_contents($file), true);
        if (!is_array($seed) || empty($seed['slug'])) {
            throw new RuntimeException('Некорректный seed: ' . basename($file));
        }
        $schemaJson = json_encode($seed['schema'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $exists->execute([$seed['slug']]);
        if ($exists->fetchColumn()) {
            $updSchema->execute([$seed['title'], $seed['sort'], $schemaJson, $seed['slug']]);
            // Новые поля из seed дописываем в существующие данные; уже заполненное не трогаем
            $cur = $pdo->prepare('SELECT data_json FROM blocks WHERE slug = ?');
            $cur->execute([$seed['slug']]);
            $have = json_decode((string)$cur->fetchColumn(), true) ?: [];
            $missing = array_diff_key($seed['data'], $have);
            if ($missing) {
                $merged = clean_by_schema($seed['schema'], $have + $missing);
                $pdo->prepare('UPDATE blocks SET data_json = ? WHERE slug = ?')
                    ->execute([json_encode($merged, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $seed['slug']]);
                $log[] = 'блок ' . $seed['slug'] . ': добавлены поля ' . implode(', ', array_keys($missing));
            }
        } else {
            $data = clean_by_schema($seed['schema'], $seed['data']);
            $insert->execute([
                $seed['slug'], $seed['title'], $seed['sort'], $schemaJson,
                json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ]);
            $log[] = 'блок ' . $seed['slug'] . ' создан';
        }
    }

    // Разовая замена видео первого блока: только прежние пути по умолчанию, свои из админки не трогаем
    if (!in_array('005_hero_video_hd', $done, true)) {
        $row = $pdo->query("SELECT data_json FROM blocks WHERE slug = 'hero'")->fetchColumn();
        $hero = json_decode((string)$row, true);
        if ($hero) {
            if (($hero['video_url'] ?? '') === '/assets/hero.mp4') {
                $hero['video_url'] = '/assets/hero-hd.mp4';
            }
            if (($hero['video_webm_url'] ?? '') === '/assets/hero.webm') {
                $hero['video_webm_url'] = '';
            }
            $pdo->prepare("UPDATE blocks SET data_json = ? WHERE slug = 'hero'")
                ->execute([json_encode($hero, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute(['005_hero_video_hd']);
        $log[] = 'миграция 005_hero_video_hd применена';
    }

    // Разовая замена на облегчённое видео первого блока; своё из админки не трогаем
    if (!in_array('006_hero_video_short', $done, true)) {
        $pdo->exec("UPDATE blocks SET data_json = REPLACE(data_json, '/assets/hero-hd.mp4', '/assets/hero-short.mp4') WHERE slug = 'hero'");
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute(['006_hero_video_short']);
        $log[] = 'миграция 006_hero_video_short применена';
    }

    // Возврат прежнего видео первого блока (WebM + MP4); своё из админки не трогаем
    if (!in_array('007_hero_video_restore', $done, true)) {
        $row = $pdo->query("SELECT data_json FROM blocks WHERE slug = 'hero'")->fetchColumn();
        $hero = json_decode((string)$row, true);
        if ($hero && ($hero['video_url'] ?? '') === '/assets/hero-short.mp4') {
            $hero['video_url'] = '/assets/hero.mp4';
            if (($hero['video_webm_url'] ?? '') === '') {
                $hero['video_webm_url'] = '/assets/hero.webm';
            }
            $pdo->prepare("UPDATE blocks SET data_json = ? WHERE slug = 'hero'")
                ->execute([json_encode($hero, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute(['007_hero_video_restore']);
        $log[] = 'миграция 007_hero_video_restore применена';
    }

    // Видео первого блока с повышенным битрейтом; своё из админки не трогаем
    if (!in_array('008_hero_video_v2', $done, true)) {
        $row = $pdo->query("SELECT data_json FROM blocks WHERE slug = 'hero'")->fetchColumn();
        $hero = json_decode((string)$row, true);
        if ($hero) {
            if (($hero['video_url'] ?? '') === '/assets/hero.mp4') {
                $hero['video_url'] = '/assets/hero-v2.mp4';
            }
            if (($hero['video_webm_url'] ?? '') === '/assets/hero.webm') {
                $hero['video_webm_url'] = '/assets/hero-v2.webm';
            }
            $pdo->prepare("UPDATE blocks SET data_json = ? WHERE slug = 'hero'")
                ->execute([json_encode($hero, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute(['008_hero_video_v2']);
        $log[] = 'миграция 008_hero_video_v2 применена';
    }

    // Возврат прежнего видео после hero-v2 (шло рывками); своё из админки не трогаем
    if (!in_array('009_hero_video_back', $done, true)) {
        $pdo->exec("UPDATE blocks SET data_json = REPLACE(REPLACE(data_json, '/assets/hero-v2.mp4', '/assets/hero.mp4'), '/assets/hero-v2.webm', '/assets/hero.webm') WHERE slug = 'hero'");
        $pdo->prepare('INSERT INTO migrations (id) VALUES (?)')->execute(['009_hero_video_back']);
        $log[] = 'миграция 009_hero_video_back применена';
    }

    // Первый администратор из конфига (пароль хранится только хэшем)
    $init = config()['initial_admin'] ?? null;
    if ($init && !empty($init['login']) && !empty($init['hash'])) {
        $n = (int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
        if ($n === 0) {
            $pdo->prepare('INSERT INTO admins (login, password_hash) VALUES (?, ?)')->execute([$init['login'], $init['hash']]);
            $log[] = 'создан администратор ' . $init['login'];
        }
    }

    return $log;
}
