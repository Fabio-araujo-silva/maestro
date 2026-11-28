# Remove o ajudante do Maestro do Windows e devolve qualquer volume que tenha ficado abaixado.

param(
  [string]$Destino = (Join-Path $env:LOCALAPPDATA 'Maestro\ajudante'),
  [string[]]$ChavesExtras = @(),
  [switch]$ApenasChavesExtras
)

$ErrorActionPreference = 'Stop'
$NomeHost = 'com.maestro.ajudante'
$Dados = Split-Path -Parent $Destino
$Chaves = @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts',
  'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts',
  'HKCU:\Software\Vivaldi\NativeMessagingHosts',
  'HKCU:\Software\Chromium\NativeMessagingHosts'
) + $ChavesExtras
if ($ApenasChavesExtras) { $Chaves = $ChavesExtras }

Write-Host ''
Write-Host '  ♪ Maestro — removendo o ajudante' -ForegroundColor Magenta
Write-Host '  ───────────────────────────────' -ForegroundColor DarkGray

try {
  # Se um fade foi interrompido, o ajudante devolve o volume do app ao abrir: abrimos uma vez.
  $ajudante = Join-Path $Destino 'maestro-ajudante.ps1'
  if ((Test-Path $ajudante) -and (Test-Path (Join-Path $Dados 'volume-backup.json'))) {
    & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File $ajudante -Verificar | Out-Null
    Write-Host '  √ Volume do app devolvido' -ForegroundColor Green
  }
  foreach ($base in $Chaves) {
    $chave = Join-Path $base $NomeHost
    if (Test-Path $chave) { Remove-Item -Force -Recurse $chave }
  }
  Write-Host '  √ Navegadores desconfigurados' -ForegroundColor Green
  if (Test-Path $Destino) { Remove-Item -Force -Recurse $Destino -ErrorAction SilentlyContinue }
  $presos = $false
  foreach ($extra in @('cache', 'volume-backup.json', 'ajudante.log', 'ajudante.log.1')) {
    $p = Join-Path $Dados $extra
    if (Test-Path $p) {
      try { Remove-Item -Force -Recurse $p } catch { $presos = $true }
    }
  }
  if ($presos) { Write-Host '  ! Alguns arquivos estão em uso: feche o Chrome e rode de novo para apagar tudo.' -ForegroundColor Yellow }
  if ((Test-Path $Dados) -and -not (Get-ChildItem $Dados)) { Remove-Item -Force $Dados }
  Write-Host '  √ Arquivos apagados' -ForegroundColor Green
  Write-Host ''
  Write-Host '  Pronto. O ajudante foi removido.' -ForegroundColor Green
  Write-Host ''
  exit 0
} catch {
  Write-Host "  × Não deu certo: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
