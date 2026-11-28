# Instala o ajudante do Maestro no Windows (só para o seu usuário, sem administrador).
#
# O que ele faz:
#  1. copia o ajudante para %LOCALAPPDATA%\Maestro\ajudante
#  2. cria o "manifesto" que diz ao Chrome onde o ajudante está e qual extensão pode usá-lo
#  3. registra esse manifesto para Chrome, Edge, Brave, Vivaldi e Chromium (HKCU)
#  4. testa se tudo funciona
#
# Para desfazer: desinstalar.cmd

param(
  # Pasta de instalação alternativa (usada nos testes automatizados).
  [string]$Destino = (Join-Path $env:LOCALAPPDATA 'Maestro\ajudante'),
  # Chaves extras do registro (usada nos testes com o Chrome de testes).
  [string[]]$ChavesExtras = @(),
  # Usa SÓ as chaves extras (testes: não mexe no Chrome de verdade).
  [switch]$ApenasChavesExtras,
  [switch]$SemTeste
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$NomeHost = 'com.maestro.ajudante'
$IdExtensao = 'dkmoimkkieiklgncfmbiofbkekanbmjm'
$Origem = Split-Path -Parent $MyInvocation.MyCommand.Path
$Arquivos = @('maestro-ajudante.ps1', 'maestro-ajudante.cmd', 'MaestroAudio.cs')
$Chaves = @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts',
  'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts',
  'HKCU:\Software\Vivaldi\NativeMessagingHosts',
  'HKCU:\Software\Chromium\NativeMessagingHosts'
) + $ChavesExtras
if ($ApenasChavesExtras) { $Chaves = $ChavesExtras }

function Write-Passo([string]$texto) { Write-Host "  → $texto" -ForegroundColor Cyan }
function Write-Ok([string]$texto) { Write-Host "  √ $texto" -ForegroundColor Green }
function Write-Aviso([string]$texto) { Write-Host "  ! $texto" -ForegroundColor Yellow }

Write-Host ''
Write-Host '  ♪ Maestro — instalando o ajudante do Spotify' -ForegroundColor Magenta
Write-Host '  ─────────────────────────────────────────────' -ForegroundColor DarkGray

try {
  # 1. Copiar arquivos
  Write-Passo 'Copiando arquivos…'
  foreach ($a in $Arquivos) {
    if (-not (Test-Path (Join-Path $Origem $a))) { throw "Arquivo '$a' não encontrado ao lado do instalador. Extraia o .zip inteiro antes de instalar." }
  }
  New-Item -ItemType Directory -Force -Path $Destino | Out-Null
  foreach ($a in $Arquivos) {
    Copy-Item -Force (Join-Path $Origem $a) (Join-Path $Destino $a)
    # Arquivos baixados da internet vêm "bloqueados"; o ajudante é nosso, então liberamos.
    Unblock-File -Path (Join-Path $Destino $a) -ErrorAction SilentlyContinue
  }
  Write-Ok "Arquivos em $Destino"

  # 2. Manifesto
  Write-Passo 'Criando o manifesto…'
  $manifesto = [ordered]@{
    name            = $NomeHost
    description     = 'Maestro — ajudante que pausa e toca apps de música do computador'
    path            = (Join-Path $Destino 'maestro-ajudante.cmd')
    type            = 'stdio'
    allowed_origins = @("chrome-extension://$IdExtensao/")
  }
  $caminhoManifesto = Join-Path $Destino "$NomeHost.json"
  $json = ConvertTo-Json -InputObject $manifesto -Depth 4
  [IO.File]::WriteAllText($caminhoManifesto, $json, (New-Object Text.UTF8Encoding $false))
  Write-Ok 'Manifesto criado'

  # 3. Registro
  Write-Passo 'Avisando os navegadores…'
  foreach ($base in $Chaves) {
    $chave = Join-Path $base $NomeHost
    New-Item -Force -Path $chave | Out-Null
    Set-ItemProperty -Path $chave -Name '(default)' -Value $caminhoManifesto
  }
  if ($ApenasChavesExtras) { Write-Ok 'Chaves extras configuradas' }
  else { Write-Ok 'Chrome, Edge, Brave, Vivaldi e Chromium configurados' }

  # 4. Teste
  if (-not $SemTeste) {
    Write-Passo 'Testando (a primeira vez demora alguns segundos)…'
    $saida = & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Destino 'maestro-ajudante.ps1') -Verificar 2>&1 | Out-String
    try {
      $d = $saida | ConvertFrom-Json
    } catch {
      throw "O teste do ajudante falhou:`n$saida"
    }
    if (-not $d.ok) { throw "O teste do ajudante falhou:`n$saida" }
    if ($d.volume) { Write-Ok 'Controle de mídia e de volume funcionando' }
    else { Write-Aviso 'Controle de mídia ok, mas sem fade de volume (o resto funciona normalmente)' }
    $spotify = @($d.apps | Where-Object { $_.id -eq 'spotify' })
    if ($spotify.Count -gt 0) { Write-Ok 'Spotify encontrado' }
    else { Write-Host '    (Abra o Spotify e dê play pelo menos uma vez para o Windows conhecê-lo.)' -ForegroundColor DarkGray }
  }

  Write-Host ''
  Write-Host '  Pronto! ' -ForegroundColor Green -NoNewline
  Write-Host 'Volte ao Chrome, abra o Maestro e escolha “Spotify”.'
  Write-Host '  Se o Chrome já estava aberto, não precisa reiniciar.' -ForegroundColor DarkGray
  Write-Host ''
  exit 0
} catch {
  Write-Host ''
  Write-Host "  × Não deu certo: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host '  Veja dicas em: https://github.com/Fabio-araujo-silva/maestro/blob/main/docs/problemas.md' -ForegroundColor DarkGray
  Write-Host ''
  exit 1
}
