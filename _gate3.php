<?php
require '/var/www/html/app/config.php';
$pdo = open_stats_pdo(false);
$cfg = chain_cfg($pdo);
$blocks = chain_recent_blocks(chain_rpc_list($cfg), 24);
$pick = $blocks[min(8, count($blocks) - 1)];
$proof = chain_proof_hex((string)$cfg['contract'], (string)$pick['parentHash'], chain_hex_int((string)$pick['timestamp']), 'ebfbov3h1w');
echo $proof, "\n";
