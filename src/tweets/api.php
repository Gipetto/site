<?php

declare(strict_types=1);

ini_set('display_errors', '0');

// Dev-only CORS: php -S only, so the Eleventy livereload page (:8080) can
// call this API. Real Apache never matches; production is same-origin.
if (str_contains($_SERVER['SERVER_SOFTWARE'] ?? '', 'Development Server')) {
    header('Access-Control-Allow-Origin: *');
}

/**
 * Read-only JSON API over the archived Twitter export (tweets.db).
 * Browsing, year filtering, and FTS5 search. No writes, ever.
 */

function fail(string $message): never
{
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(
        ['error' => $message],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
    exit;
}

function render(array $payload): never
{
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
    exit;
}

$pageParam = (string) ($_GET['page'] ?? '1');
$pageSizeParam = (string) ($_GET['pageSize'] ?? '100');
$year = $_GET['year'] ?? null;
if ($year !== null) {
    $year = (string) $year;
}
$q = $_GET['q'] ?? null;
if ($q !== null) {
    $q = trim((string) $q);
    if ($q === '') {
        $q = null;
    }
}

if (preg_match('/\A[1-9][0-9]*\z/', $pageParam) !== 1) {
    fail('page must be an integer greater than or equal to 1');
}
$page = (int) $pageParam;

if (preg_match('/\A[0-9]+\z/', $pageSizeParam) !== 1) {
    fail('pageSize must be an integer between 1 and 100');
}
// Numeric sizes outside the range are clamped, not rejected; only
// non-numeric input is a 400. meta.pageSize reports the clamped value.
$pageSize = min(100, max(1, (int) $pageSizeParam));

if ($year !== null && preg_match('/\A[0-9]{4}\z/', $year) !== 1) {
    fail('year must be exactly four digits');
}

try {
    $db = new SQLite3(
        __DIR__ . '/tweets.db',
        SQLITE3_OPEN_READONLY
    );
    $db->enableExceptions(true);

    $offset = ($page - 1) * $pageSize;

    if ($q !== null) {
        $countSql = 'SELECT COUNT(*) FROM tweets_fts WHERE tweets_fts MATCH :q';
        $listSql = 'SELECT t.id, t.created_at, t.full_text, t.in_reply_to_screen_name, '
            . "t.entities, "
            . "snippet(tweets_fts, 0, '[', ']', ' … ', 10) AS snippet "
            . 'FROM tweets_fts '
            . 'JOIN tweets t ON t.rowid = tweets_fts.rowid '
            . 'WHERE tweets_fts MATCH :q '
            . 'ORDER BY rank '
            . 'LIMIT :limit OFFSET :offset';
    } else {
        $where = '';
        if ($year !== null) {
            $where = ' WHERE substr(created_at, 1, 4) = :year';
        }
        $countSql = 'SELECT COUNT(*) FROM tweets' . $where;
        $listSql = 'SELECT id, created_at, full_text, in_reply_to_screen_name, entities '
            . 'FROM tweets' . $where . ' '
            . 'ORDER BY created_at DESC, id DESC '
            . 'LIMIT :limit OFFSET :offset';
    }

    $countStmt = $db->prepare($countSql);
    $listStmt = $db->prepare($listSql);

    if ($q !== null) {
        $countStmt->bindValue(':q', $q, SQLITE3_TEXT);
        $listStmt->bindValue(':q', $q, SQLITE3_TEXT);
    } elseif ($year !== null) {
        $countStmt->bindValue(':year', $year, SQLITE3_TEXT);
        $listStmt->bindValue(':year', $year, SQLITE3_TEXT);
    }

    $listStmt->bindValue(':limit', $pageSize, SQLITE3_INTEGER);
    $listStmt->bindValue(':offset', $offset, SQLITE3_INTEGER);

    $total = (int) $countStmt->execute()->fetchArray(SQLITE3_NUM)[0];

    $tweets = [];
    $result = $listStmt->execute();
    while ($row = $result->fetchArray(SQLITE3_ASSOC)) {
        $tweet = [
            'id' => $row['id'],
            'created_at' => $row['created_at'],
            'full_text' => $row['full_text'],
            'in_reply_to_screen_name' => $row['in_reply_to_screen_name'],
            'entities' => $row['entities'] !== null
                ? json_decode($row['entities'], true)
                : null,
        ];
        if ($q !== null) {
            $tweet['snippet'] = $row['snippet'];
        }
        $tweets[] = $tweet;
    }

    render([
        'tweets' => $tweets,
        'meta' => [
            'page' => $page,
            'pageSize' => $pageSize,
            'results' => $total,
            'filter' => [
                'year' => $year === null ? null : (int) $year,
                'q' => $q,
            ],
        ],
    ]);
} catch (Throwable $e) {
    // Malformed FTS5 queries (q=AND, unbalanced quotes) land here.
    // Never leak paths or traces; the client only needs "bad query".
    fail('invalid request');
}
