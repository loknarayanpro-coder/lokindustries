# JARVIS One-Click Hosting & Android Launcher
# Builds frontend PWA, runs backend on 0.0.0.0:4000 (LAN + Cloud ready),
# and prints your Android Wi-Fi URL + optional Cloudflare HTTPS public tunnel command.

$ErrorActionPreference = "Stop"

Write-Host "==> Building JARVIS PWA frontend..." -ForegroundColor Yellow
npm --prefix frontend run build

$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress)
Write-Host ""
Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host "  JARVIS READY" -ForegroundColor Yellow
Write-Host "  PC URL:       http://localhost:4000" -ForegroundColor White
if ($ip) {
  Write-Host "  Android Wi-Fi: http://${ip}:4000" -ForegroundColor Green
  Write-Host "  (Open on Android Chrome -> Menu -> Install app)" -ForegroundColor Gray
}
Write-Host "  Public HTTPS:  winget install Cloudflare.cloudflared" -ForegroundColor Cyan
Write-Host "                 cloudflared tunnel --url http://localhost:4000" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host ""

npm --prefix backend start
