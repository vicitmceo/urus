<?php
if (function_exists('panel_domain_normalize')) {
    return;
}
/**
 * Panel domain pool management
 * Auto-extracted from config.php
 */



// ─── PANEL DOMAINS ────────────────────────────────────────────────────────────

function panel_domain_normalize(string $raw): string {
    $raw = trim(strtolower($raw));
    $raw = preg_replace('#^https?://#i', '', $raw);
    $raw = rtrim($raw, '/');
    return $raw;
}


function panel_domain_list(PDO $pdo): array {
    try {
        $stmt = $pdo->query("SELECT id, domain, created_at FROM panel_domains ORDER BY id ASC");
        return $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
    } catch (Exception $e) {
        return [];
    }
}

function panel_domain_stream_counts(PDO $pdo): array {
    try {
        $rows = $pdo->query("SELECT domain_ids FROM files WHERE domain_ids != '' AND domain_ids != '[]'")->fetchAll(PDO::FETCH_COLUMN);
    } catch (Exception $e) {
        return [];
    }
    $counts = [];
    foreach ($rows as $raw) {
        $ids = json_decode((string)$raw, true);
        if (!is_array($ids)) continue;
        foreach ($ids as $id) {
            $id = (string)$id;
            $counts[$id] = ($counts[$id] ?? 0) + 1;
        }
    }
    return $counts;
}


function panel_domain_add(PDO $pdo, string $domain): array {
    $domain = panel_domain_normalize($domain);
    if ($domain === '') return ['error' => 'empty'];
    if (strlen($domain) > 253) return ['error' => 'too_long'];
    try {
        $pdo->prepare("INSERT INTO panel_domains (domain) VALUES (?)")->execute([$domain]);
        return ['ok' => 1, 'domain' => $domain, 'id' => (int)$pdo->lastInsertId()];
    } catch (Exception $e) {
        return ['error' => 'exists'];
    }
}


function panel_domain_delete(PDO $pdo, int $id): array {
    $pdo->prepare("DELETE FROM panel_domains WHERE id = ?")->execute([$id]);
    return ['ok' => 1];
}

function stream_set_domain_ids(PDO $pdo, string $token, array $domainIds): void {
    $clean = array_values(array_unique(array_map('strval', array_slice($domainIds, 0, 3))));
    $pdo->prepare("UPDATE files SET domain_ids = ? WHERE token = ?")
        ->execute([json_encode($clean), $token]);
}

function stream_get_domain_ids(PDO $pdo, string $token): array {
    $stmt = $pdo->prepare("SELECT domain_ids FROM files WHERE token = ? LIMIT 1");
    $stmt->execute([$token]);
    $raw = $stmt->fetchColumn();
    if (!$raw || $raw === '[]') return [];
    $decoded = json_decode((string)$raw, true);
    return is_array($decoded) ? array_values($decoded) : [];
}

function stream_payload_host(array $domainIds, string $fallback): string {
    $clean = [];
    foreach ($domainIds as $d) {
        $d = panel_domain_normalize((string)$d);
        if ($d !== '') {
            $clean[] = $d;
        }
    }
    if (isset($clean[1])) {
        return $clean[1];
    }
    if (isset($clean[0])) {
        return $clean[0];
    }
    return panel_domain_normalize($fallback);
}

function stream_embed_domains(array $domainIds): array {
    $out = [];
    foreach ($domainIds as $d) {
        $d = panel_domain_normalize((string)$d);
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    return $out;
}

function stream_command_host(PDO $pdo, string $token, string $fallback): string {
    return stream_payload_host(stream_get_domain_ids($pdo, $token), $fallback);
}

