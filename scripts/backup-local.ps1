# Local database backup (+ optional verified restore into a scratch DB). Production backups = Supabase managed backups / PITR (see docs/OPERATIONS.md).
# Usage: .\scripts\backup-local.ps1 [-Verify]
param([switch]$Verify)
$ErrorActionPreference = "Stop"
$c = "supabase_db_richco"
if ((docker ps --filter "name=$c" --format '{{.Names}}') -ne $c) { throw "Local Supabase DB container '$c' is not running." }
New-Item -ItemType Directory -Force backups | Out-Null
$f = "backups\richco-local-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
docker exec $c pg_dump -U postgres -Fc postgres | Set-Content -Path $f -AsByteStream -ErrorAction SilentlyContinue
if (-not (Test-Path $f) -or (Get-Item $f).Length -lt 10000) { cmd /c "docker exec $c pg_dump -U postgres -Fc postgres > $f" }
"Backup written: $f ($([math]::Round((Get-Item $f).Length/1KB)) KB)"
if ($Verify) {
  docker exec $c psql -U postgres -tAc "drop database if exists richco_restore_check" -c "create database richco_restore_check" | Out-Null
  cmd /c "docker exec -i $c pg_restore -U postgres -d richco_restore_check --no-owner --no-privileges < $f" 2>$null
  foreach ($t in "products","orders","pages","settings","inventory") {
    "{0}: main={1} restored={2}" -f $t, (docker exec $c psql -U postgres -d postgres -tAc "select count(*) from public.$t"), (docker exec $c psql -U postgres -d richco_restore_check -tAc "select count(*) from public.$t")
  }
  docker exec $c psql -U postgres -tAc "drop database richco_restore_check" | Out-Null; "Scratch database dropped (main database untouched)."
}