# RICHCO - restrict inbound access to the LOCAL Supabase ports (55320-55329).  NOT run automatically.
# Usage (elevated PowerShell):   .\scripts\firewall-local-supabase.ps1 -Action Add | Remove | Status
#
# What it does: creates ONE inbound BLOCK rule on ALL network profiles (Domain/Private/Public) for TCP 55320-55329,
# applying to every remote address EXCEPT loopback (127.0.0.0/8) and the private ranges used by Docker Desktop / WSL
# (172.16.0.0/12). Block rules override allow rules, so Wi-Fi/LAN devices (e.g. 192.168.x.x, 10.x.x.x) are refused,
# while the Next.js app (127.0.0.1) and Docker containers (host.docker.internal / 172.x) keep working.
# It does not touch any other port or the one21eight-local project (ports 54321-54324).
# Remove with -Action Remove. Disruption risk: a LAN device (phone testing, another PC) can no longer reach these ports.
param([ValidateSet("Add","Remove","Status")][string]$Action = "Status")
$name = "RICHCO-local-supabase-block-lan"
$ports = "55320-55329"
# Complement of 127.0.0.0/8 and 172.16.0.0/12:
$remote = @("0.0.0.0-126.255.255.255","128.0.0.0-172.15.255.255","172.32.0.0-255.255.255.255")
switch ($Action) {
  "Add" {
    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $isAdmin) { throw "Run from an elevated (Administrator) PowerShell." }
    if (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue) { Remove-NetFirewallRule -DisplayName $name }
    New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Block -Protocol TCP -LocalPort $ports -RemoteAddress $remote -Profile Any | Out-Null
    Write-Host "Added '$name'. Verify: npm run dev + http://localhost:3000/api/health should still report db: up."
  }
  "Remove" { Remove-NetFirewallRule -DisplayName $name -ErrorAction Stop; Write-Host "Removed '$name'." }
  "Status" { Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Format-List DisplayName, Enabled, Direction, Action, Profile; if (-not $?) { } }
}
