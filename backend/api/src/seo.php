<?php
declare(strict_types=1);

/**
 * SEO: главная страница с метатегами и готовым текстом для поисковиков, robots.txt, sitemap.xml.
 * Данные берутся из блоков в БД. React при загрузке заменяет содержимое #root.
 */

function seo_e(mixed $v): string
{
    return htmlspecialchars((string)$v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function seo_origin(): string
{
    $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    $host = preg_replace('/[^a-z0-9.:-]/', '', $host) ?: 'localhost';
    return 'https://' . preg_replace('/^www\./', '', $host);
}

function seo_blocks(): array
{
    $out = [];
    foreach (db()->query('SELECT slug, data_json FROM blocks')->fetchAll() as $r) {
        $out[$r['slug']] = json_decode($r['data_json'], true) ?: [];
    }
    return $out;
}

function seo_serve(string $kind): never
{
    $origin = seo_origin();
    if ($kind === 'robots') {
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: public, max-age=3600');
        echo "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /enterforadmin\n\nSitemap: $origin/sitemap.xml\n";
        exit;
    }
    if ($kind === 'sitemap') {
        $last = '';
        try {
            $last = (string)db()->query('SELECT MAX(updated_at) FROM blocks')->fetchColumn();
        } catch (Throwable) {
        }
        header('Content-Type: application/xml; charset=utf-8');
        header('Cache-Control: public, max-age=3600');
        echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
            . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' . seo_e($origin . '/') . '</loc>'
            . ($last !== '' ? '<lastmod>' . seo_e(substr(str_replace(' ', 'T', $last), 0, 10)) . '</lastmod>' : '')
            . '<changefreq>monthly</changefreq><priority>1.0</priority></url></urlset>';
        exit;
    }

    $file = dirname(__DIR__, 2) . '/index.html';
    $html = is_file($file) ? (string)file_get_contents($file) : '';
    if ($html === '') {
        http_response_code(404);
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    try {
        echo seo_page($html, seo_blocks(), $origin);
    } catch (Throwable $e) {
        error_log('[ensys seo] ' . $e);
        echo $html; // без SEO-вставки сайт всё равно работает
    }
    exit;
}

function seo_page(string $html, array $b, string $origin): string
{
    $site = $b['site'] ?? [];
    $name = (string)($site['brand_name'] ?? 'ЭНСИС');
    $title = (string)($site['meta_title'] ?? $name);
    $desc = (string)($site['meta_description'] ?? '');
    $url = $origin . '/';
    $image = $origin . '/assets/hero.jpg';
    $phone = (string)($site['phone'] ?? '');
    $phoneOk = strlen(preg_replace('/\D/', '', $phone)) >= 10 && substr(preg_replace('/\D/', '', $phone), -10) !== '0000000000'; // заглушка «+7 (000) 000-00-00» не публикуем
    $city = trim((string)preg_replace('/^г\.?\s*/u', '', (string)($site['city'] ?? '')));

    $ld = [
        '@context' => 'https://schema.org',
        '@type' => 'Organization',
        'name' => 'ООО «' . $name . '»',
        'alternateName' => $name,
        'url' => $url,
        'logo' => $origin . '/assets/ensys-mark-color.svg',
        'description' => (string)(($b['footer']['description'] ?? '') ?: $desc),
        'email' => (string)($site['email'] ?? ''),
    ];
    if ($phoneOk) {
        $ld['telephone'] = $phone;
    }
    if ($city !== '') {
        $ld['address'] = ['@type' => 'PostalAddress', 'addressLocality' => $city, 'addressCountry' => 'RU'];
        $ld['areaServed'] = 'RU';
    }
    $ld = array_filter($ld, fn($v) => $v !== '' && $v !== null);

    $head = '<meta name="description" content="' . seo_e($desc) . '">' . "\n"
        . '<meta name="robots" content="index, follow, max-image-preview:large">' . "\n"
        . '<meta name="theme-color" content="#014793">' . "\n"
        . '<link rel="canonical" href="' . seo_e($url) . '">' . "\n"
        . '<meta property="og:type" content="website">' . "\n"
        . '<meta property="og:locale" content="ru_RU">' . "\n"
        . '<meta property="og:site_name" content="' . seo_e($name) . '">' . "\n"
        . '<meta property="og:title" content="' . seo_e($title) . '">' . "\n"
        . '<meta property="og:description" content="' . seo_e($desc) . '">' . "\n"
        . '<meta property="og:url" content="' . seo_e($url) . '">' . "\n"
        . '<meta property="og:image" content="' . seo_e($image) . '">' . "\n"
        . '<meta name="twitter:card" content="summary_large_image">' . "\n"
        . '<script type="application/ld+json">' . str_replace('</', '<\/', json_encode($ld, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '</script>' . "\n";

    // Старые теги из статичного index.html убираем, чтобы не было дублей
    $html = preg_replace('~<title>.*?</title>~su', '<title>' . seo_e($title) . '</title>', $html, 1);
    $html = preg_replace('~<meta\s+name="(description|robots|theme-color)"[^>]*>\s*~i', '', $html);
    $html = preg_replace('~</title>~', "</title>\n" . str_replace('\\', '\\\\', $head), $html, 1);

    $body = seo_body($b);
    $html = preg_replace('~<div id="root">\s*</div>~', '<div id="root">' . str_replace('\\', '\\\\', $body) . '</div>', $html, 1);
    return $html;
}

/** Текст страницы в семантической вёрстке: то, что видит робот до выполнения скриптов. */
function seo_body(array $b): string
{
    $e = 'seo_e';
    $site = $b['site'] ?? [];
    $hero = $b['hero'] ?? [];
    $o = '<main>';
    $o .= '<header><p>' . $e($site['brand_name'] ?? '') . ' — ' . $e($site['brand_sub'] ?? '') . '</p>';
    if (!empty($site['nav'])) {
        $o .= '<nav>';
        foreach ($site['nav'] as $n) {
            $o .= '<a href="' . $e($n['href'] ?? '#') . '">' . $e($n['label'] ?? '') . '</a> ';
        }
        $o .= '</nav>';
    }
    $o .= '</header>';
    $o .= '<section><p>' . $e($hero['eyebrow'] ?? '') . '</p><h1>' . $e(trim(($hero['title'] ?? '') . ' ' . ($hero['title_accent'] ?? ''))) . '</h1><p>' . $e($hero['lead'] ?? '') . '</p></section>';

    $sv = $b['services'] ?? [];
    if ($sv) {
        $o .= '<section id="services"><h2>' . $e($sv['title'] ?? '') . '</h2><p>' . $e($sv['lead'] ?? '') . '</p>';
        foreach ($sv['items'] ?? [] as $it) {
            $o .= '<h3>' . $e($it['title'] ?? '') . ' — ' . $e($it['subtitle'] ?? '') . '</h3><ul>';
            foreach ($it['points'] ?? [] as $p) {
                $o .= '<li>' . $e($p) . '</li>';
            }
            $o .= '</ul>';
        }
        $o .= '</section>';
    }
    $sy = $b['systems'] ?? [];
    if ($sy) {
        $o .= '<section id="systems"><h2>' . $e($sy['title'] ?? '') . '</h2><ul>';
        foreach ($sy['items'] ?? [] as $it) {
            $o .= '<li><strong>' . $e($it['title'] ?? '') . '</strong> — ' . $e($it['name'] ?? '') . ': ' . $e(implode(', ', $it['works'] ?? [])) . '</li>';
        }
        $o .= '</ul></section>';
    }
    $pr = $b['process'] ?? [];
    if ($pr) {
        $o .= '<section id="process"><h2>' . $e($pr['title'] ?? '') . '</h2><p>' . $e($pr['lead'] ?? '') . '</p><ol>';
        foreach ($pr['steps'] ?? [] as $s) {
            $o .= '<li><strong>' . $e($s['title'] ?? '') . '</strong>. ' . $e($s['text'] ?? '') . '</li>';
        }
        $o .= '</ol></section>';
    }
    $dc = $b['docs'] ?? [];
    if ($dc) {
        $o .= '<section id="certificates"><h2>' . $e($dc['title'] ?? '') . '</h2><p>' . $e($dc['lead'] ?? '') . '</p><ul>';
        foreach ($dc['items'] ?? [] as $it) {
            $o .= '<li><strong>' . $e($it['title'] ?? '') . '</strong>. ' . $e($it['text'] ?? '') . '</li>';
        }
        $o .= '</ul></section>';
    }
    $ct = $b['contacts'] ?? [];
    if ($ct) {
        $o .= '<section id="contacts"><h2>' . $e($ct['title'] ?? '') . '</h2><p>' . $e($ct['lead'] ?? '') . '</p>'
            . '<p>' . $e($site['city'] ?? '') . '</p>'
            . '<p><a href="mailto:' . $e($site['email'] ?? '') . '">' . $e($site['email'] ?? '') . '</a></p></section>';
    }
    $hi = trim((string)($hero['history_text'] ?? ''));
    if ($hi !== '') {
        $o .= '<section><h2>' . $e($hero['history_title'] ?? '') . '</h2>';
        foreach (preg_split('/\n\s*\n/u', $hi) ?: [] as $p) {
            $o .= '<p>' . $e(trim($p)) . '</p>';
        }
        $o .= '</section>';
    }
    return $o . '</main>';
}
