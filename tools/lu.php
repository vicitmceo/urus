<?php
require __DIR__ . '/../app/config.php';
$pdo = open_stats_pdo(false);
foreach ($pdo->query('SELECT id,username,role,LEFT(password_hash,20) AS h,created_at FROM dash_users ORDER BY id LIMIT 20')->fetchAll(PDO::FETCH_ASSOC) as $r) {
    echo str_pad((string)$r['id'], 3, ' ', STR_PAD_LEFT), '  ',
         str_pad($r['username'], 20), '  ',
         str_pad($r['role'], 8), '  ',
         $r['h'], '…  ',
         $r['created_at'], "\n";
}
