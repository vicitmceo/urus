#!/usr/bin/env php
<?php
/**
 * Применение индексов для производительности панели.
 * Запуск: php tools/apply_indexes.php
 */

require_once __DIR__ . '/../app/config.php';
require_once __DIR__ . '/../lib/sql_indexes.php';

echo "=== Применение индексов производительности ===\n\n";

try {
    $pdo = open_stats_pdo(false);
    
    echo "База: " . (db_is_mysql() ? "MySQL" : "SQLite") . "\n";
    echo "Применяем индексы...\n\n";
    
    $result = cfmd_apply_indexes($pdo, false, true);
    
    echo "\n=== РЕЗУЛЬТАТЫ ===\n\n";
    
    if ($result['created']) {
        echo "✓ Создано индексов: " . count($result['created']) . "\n";
        foreach ($result['created'] as $name) {
            echo "  + {$name}\n";
        }
        echo "\n";
    }
    
    if ($result['skipped']) {
        echo "⊘ Пропущено (уже есть): " . count($result['skipped']) . "\n";
        if (count($result['skipped']) <= 20) {
            foreach ($result['skipped'] as $name) {
                echo "  = {$name}\n";
            }
        } else {
            echo "  (всего " . count($result['skipped']) . " индексов)\n";
        }
        echo "\n";
    }
    
    if ($result['missing_table']) {
        echo "⚠ Таблицы не найдены: " . count($result['missing_table']) . "\n";
        foreach ($result['missing_table'] as $msg) {
            echo "  - {$msg}\n";
        }
        echo "\n";
    }
    
    if ($result['missing_column']) {
        echo "⚠ Колонки не найдены: " . count($result['missing_column']) . "\n";
        foreach ($result['missing_column'] as $msg) {
            echo "  - {$msg}\n";
        }
        echo "\n";
    }
    
    if ($result['failed']) {
        echo "✗ Ошибки: " . count($result['failed']) . "\n";
        foreach ($result['failed'] as $name => $error) {
            echo "  ! {$name}: {$error}\n";
        }
        echo "\n";
    }
    
    if (db_is_mysql()) {
        echo "\n=== Проверка структуры таблиц (MySQL) ===\n\n";
        $warns = cfmd_mysql_table_hints($pdo, true);
        if (!$warns) {
            echo "✓ Все таблицы используют InnoDB и utf8mb4\n";
        }
    }
    
    echo "\n✓ Готово!\n";
    
} catch (Throwable $e) {
    echo "\n✗ ОШИБКА: " . $e->getMessage() . "\n";
    echo $e->getTraceAsString() . "\n";
    exit(1);
}
