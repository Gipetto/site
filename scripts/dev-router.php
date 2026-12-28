<?php
/**
 * Router for the `make serve` PHP dev server (php -S ... scripts/dev-router.php).
 *
 * php -S sends no cache validators on static files, so browsers keep serving
 * stale CSS/JS for the whole session. Headers set here are also dropped on
 * `return false` static passthrough, so static files are served directly with
 * Cache-Control: no-store. PHP files (api.php) still fall through to php -S.
 * Also denies .db reads, matching the production .htaccess rule.
 */

header('Cache-Control: no-store');

$root = realpath(dirname(__DIR__) . '/_site');
$path = '/' . ltrim(urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)), '/');

if (substr($path, -3) === '.db') {
    http_response_code(403);
    header('Content-Type: text/plain');
    echo "Forbidden\n";
    return true;
}

$file = $root === false ? false : realpath($root . $path);

if ($file === false || strpos($file, $root . DIRECTORY_SEPARATOR) !== 0) {
    return false; // missing or outside _site: let php -S 404
}

if (is_dir($file)) {
    $file = realpath($file . '/index.html');
    if ($file === false) {
        return false;
    }
}

if (substr($file, -4) === '.php') {
    return false; // let php -S execute it (header above still applies)
}

$types = [
    'html' => 'text/html; charset=UTF-8',
    'css' => 'text/css; charset=UTF-8',
    'js' => 'text/javascript; charset=UTF-8',
    'json' => 'application/json',
    'svg' => 'image/svg+xml',
    'png' => 'image/png',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    'ico' => 'image/x-icon',
    'txt' => 'text/plain; charset=UTF-8',
    'xml' => 'application/xml',
    'woff' => 'font/woff',
    'woff2' => 'font/woff2',
];
$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));

header('Content-Type: ' . ($types[$ext] ?? 'application/octet-stream'));
header('Content-Length: ' . filesize($file));
readfile($file);
return true;
