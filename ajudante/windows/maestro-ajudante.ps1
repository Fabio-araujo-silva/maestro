# Maestro — ajudante para Windows
#
# O Chrome abre este programa (via Native Messaging) quando a extensão precisa
# controlar um app de música do computador, como o Spotify. A conversa é feita
# pela entrada/saída padrão: cada mensagem é um JSON precedido de 4 bytes com
# o tamanho (little-endian), como manda o protocolo do Chrome.
#
# Pausar/tocar: usa os "Controles de Transporte de Mídia do Sistema" do Windows
# (os mesmos dos botões de mídia do teclado), mas mirando SÓ no app escolhido.
# Fade: ajusta o volume do app no Mixer de volume (MaestroAudio.cs).
#
# Uso manual para diagnóstico:  powershell -File maestro-ajudante.ps1 -Verificar

param(
  [switch]$Verificar
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$script:Versao = '1.0.0'
$script:Pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
$script:Dados = Join-Path $env:LOCALAPPDATA 'Maestro'
$script:ArquivoBackup = Join-Path $script:Dados 'volume-backup.json'
$script:ArquivoLog = Join-Path $script:Dados 'ajudante.log'
$script:Navegadores = 'chrome|chromium|msedge|brave|opera|vivaldi|firefox|308046B0AF4A39CB|arc\.exe|thebrowser'

New-Item -ItemType Directory -Force -Path $script:Dados | Out-Null

function Write-Log([string]$texto) {
  try {
    if ((Test-Path $script:ArquivoLog) -and (Get-Item $script:ArquivoLog).Length -gt 256KB) {
      Move-Item -Force $script:ArquivoLog "$script:ArquivoLog.1"
    }
    Add-Content -Path $script:ArquivoLog -Value ("{0:yyyy-MM-dd HH:mm:ss.fff} {1}" -f (Get-Date), $texto) -Encoding UTF8
  } catch { }
}

# ───────────────────────── volume por app (C#) ─────────────────────────

function Initialize-Audio {
  $fonte = Join-Path $script:Pasta 'MaestroAudio.cs'
  $codigo = [IO.File]::ReadAllText($fonte)
  $sha = [Security.Cryptography.SHA256]::Create()
  $hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($codigo)) | Select-Object -First 8 | ForEach-Object { $_.ToString('x2') })
  $cache = Join-Path $script:Dados "cache\MaestroAudio-$hash.dll"
  if (-not (Test-Path $cache)) {
    # Compila num nome temporário e só depois move: dois ajudantes abrindo juntos não se atrapalham.
    New-Item -ItemType Directory -Force -Path (Split-Path $cache) | Out-Null
    $temporario = "$cache.$PID.tmp"
    try {
      Add-Type -TypeDefinition $codigo -OutputAssembly $temporario -OutputType Library | Out-Null
      Move-Item -Force $temporario $cache
    } catch {
      Remove-Item -Force $temporario -ErrorAction SilentlyContinue
    }
  }
  if (Test-Path $cache) {
    Add-Type -Path $cache | Out-Null
  } else {
    Add-Type -TypeDefinition $codigo | Out-Null
  }
}

# Se o volume por app não estiver disponível, o ajudante continua funcionando, só que sem fade.
class AlvoVazio {
  [int]$Quantidade = 0
  [float[]] Ler() { return [float[]]@() }
  [void] Definir([float[]]$valores) { }
  [void] DefinirTodos([float]$valor) { }
  [void] Rampa([float[]]$de, [float[]]$para, [int]$ms) { }
  [void] Dispose() { }
}
$script:TemAudio = $false

# ───────────────────────── mídia do sistema (WinRT) ─────────────────────────

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$script:AsTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Wait-WinRt($operacao, [Type]$tipo, [int]$limiteMs = 5000) {
  $tarefa = $script:AsTask.MakeGenericMethod($tipo).Invoke($null, @($operacao))
  if (-not $tarefa.Wait($limiteMs)) { throw 'tempo-esgotado' }
  return $tarefa.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$script:TipoGerente = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$script:TipoPropriedades = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$script:Gerente = $null

function Get-Gerente {
  if ($null -eq $script:Gerente) {
    $script:Gerente = Wait-WinRt ($script:TipoGerente::RequestAsync()) $script:TipoGerente
  }
  return $script:Gerente
}

function Test-Navegador([string]$aumid) {
  return $aumid -match $script:Navegadores
}

function Test-App([string]$aumid, [string]$app) {
  if ($app -eq 'spotify') { return $aumid -match 'spotify' }
  return $aumid -eq $app
}

function Find-Sessao([string]$app) {
  foreach ($s in (Get-Gerente).GetSessions()) {
    if (Test-App $s.SourceAppUserModelId $app) { return $s }
  }
  return $null
}

function Get-StatusDaSessao($sessao) {
  try { return [string]$sessao.GetPlaybackInfo().PlaybackStatus } catch { return 'Closed' }
}

function Get-Faixa($sessao) {
  try {
    $p = Wait-WinRt ($sessao.TryGetMediaPropertiesAsync()) $script:TipoPropriedades 1500
    return @{ titulo = [string]$p.Title; artista = [string]$p.Artist }
  } catch {
    return @{ titulo = ''; artista = '' }
  }
}

$script:NomesIniciar = $null
function Get-NomeAmigavel([string]$aumid) {
  if ($aumid -match 'spotify') { return 'Spotify' }
  if ($aumid -like '*.exe') { return [IO.Path]::GetFileNameWithoutExtension($aumid) }
  # Apps da Microsoft Store: o nome bonito vem do Menu Iniciar (consulta lenta, feita uma vez).
  if ($null -eq $script:NomesIniciar) {
    $script:NomesIniciar = @{}
    try { foreach ($a in Get-StartApps) { $script:NomesIniciar[$a.AppID] = $a.Name } } catch { }
  }
  if ($script:NomesIniciar.ContainsKey($aumid)) { return $script:NomesIniciar[$aumid] }
  $pacote = (($aumid -split '!')[0] -split '_')[0]
  return ($pacote -split '\.')[-1]
}

function Get-IdDoApp([string]$aumid) {
  if ($aumid -match 'spotify') { return 'spotify' }
  return $aumid
}

function Get-Apps {
  $apps = @()
  foreach ($s in (Get-Gerente).GetSessions()) {
    $aumid = $s.SourceAppUserModelId
    if (Test-Navegador $aumid) { continue }
    $apps += [ordered]@{
      id      = Get-IdDoApp $aumid
      nome    = Get-NomeAmigavel $aumid
      tocando = (Get-StatusDaSessao $s) -eq 'Playing'
    }
  }
  return , $apps
}

# Nomes de processo e trechos do caminho para achar as sessões de áudio do app.
function Get-ChavesDeAudio([string]$aumid) {
  $processos = @()
  $trechos = @()
  if ($aumid -like '*.exe') {
    $processos += [IO.Path]::GetFileNameWithoutExtension($aumid)
    $trechos += '\' + [IO.Path]::GetFileName($aumid)
  } elseif ($aumid -match '!') {
    $pacote = (($aumid -split '!')[0] -split '_')[0]
    if ($pacote) { $trechos += $pacote }
    $processos += ($aumid -split '!')[-1]
  } else {
    $processos += $aumid
  }
  if ($aumid -match 'spotify') { $processos += 'Spotify' }
  return @{ processos = [string[]]$processos; trechos = [string[]]$trechos }
}

function Open-AudioDoApp([string]$aumid) {
  if (-not $script:TemAudio) { return [AlvoVazio]::new() }
  $chaves = Get-ChavesDeAudio $aumid
  try {
    return [Maestro.AudioPorApp]::Abrir($chaves.processos, $chaves.trechos)
  } catch {
    Write-Log "volume por app indisponível: $($_.Exception.Message)"
    return [AlvoVazio]::new()
  }
}

# ───────────────────────── backup do volume ─────────────────────────
# Se algo der errado no meio de um fade, o volume original do app fica salvo
# aqui e é devolvido na próxima vez que o ajudante abrir (ou na desinstalação).

function Save-Backup([string]$aumid, [float[]]$valores) {
  $obj = [ordered]@{ aumid = $aumid; valores = $valores; quando = (Get-Date).ToString('o') }
  [IO.File]::WriteAllText($script:ArquivoBackup, (ConvertTo-Json -InputObject $obj -Compress))
}

function Remove-Backup {
  if (Test-Path $script:ArquivoBackup) { Remove-Item -Force $script:ArquivoBackup }
}

function Read-Backup {
  if (-not (Test-Path $script:ArquivoBackup)) { return $null }
  try { return [IO.File]::ReadAllText($script:ArquivoBackup) | ConvertFrom-Json } catch { return $null }
}

function Restore-Backup {
  $b = Read-Backup
  if ($null -eq $b) { return }
  try {
    $alvo = Open-AudioDoApp $b.aumid
    if ($alvo.Quantidade -gt 0) {
      $alvo.Definir([float[]]@($b.valores | ForEach-Object { [float]$_ }))
      Write-Log "volume restaurado do backup para $($b.aumid)"
    }
    $alvo.Dispose()
  } catch {
    Write-Log "falha ao restaurar backup: $($_.Exception.Message)"
  }
  Remove-Backup
}

# ───────────────────────── ações ─────────────────────────

function Wait-Status($sessao, [scriptblock]$condicao, [int]$limiteMs) {
  $relogio = [Diagnostics.Stopwatch]::StartNew()
  while ($relogio.ElapsedMilliseconds -lt $limiteMs) {
    if (& $condicao (Get-StatusDaSessao $sessao)) { return $true }
    Start-Sleep -Milliseconds 25
  }
  return (& $condicao (Get-StatusDaSessao $sessao))
}

function Get-Numero($msg, [string]$nome, [double]$padrao) {
  $p = $msg.PSObject.Properties[$nome]
  if ($null -eq $p -or $null -eq $p.Value) { return $padrao }
  try { return [double]$p.Value } catch { return $padrao }
}

function Get-Texto($msg, [string]$nome, [string]$padrao) {
  $p = $msg.PSObject.Properties[$nome]
  if ($null -eq $p -or $null -eq $p.Value) { return $padrao }
  return [string]$p.Value
}

$script:Abaixado = $null # @{ aumid; valores } enquanto o app está com volume abaixado

function Invoke-Ola {
  return [ordered]@{ ok = $true; versao = $script:Versao; sistema = 'windows'; apps = (Get-Apps) }
}

function Invoke-Status([string]$app) {
  $s = Find-Sessao $app
  if ($null -eq $s) {
    $rodando = $false
    if ($app -eq 'spotify') { $rodando = $null -ne (Get-Process -Name 'Spotify' -ErrorAction SilentlyContinue) }
    return [ordered]@{ ok = $true; rodando = $rodando; tocando = $false; titulo = ''; artista = '' }
  }
  $faixa = Get-Faixa $s
  return [ordered]@{
    ok      = $true
    rodando = $true
    tocando = (Get-StatusDaSessao $s) -eq 'Playing'
    nome    = Get-NomeAmigavel $s.SourceAppUserModelId
    titulo  = $faixa.titulo
    artista = $faixa.artista
  }
}

function Invoke-Pausar([string]$app, [int]$fadeMs) {
  $s = Find-Sessao $app
  if ($null -eq $s) { return [ordered]@{ ok = $false; erro = 'app-nao-encontrado' } }
  if ((Get-StatusDaSessao $s) -ne 'Playing') { return [ordered]@{ ok = $true; tocava = $false } }
  $aumid = $s.SourceAppUserModelId
  $alvo = Open-AudioDoApp $aumid
  $originais = $null
  try {
    if ($null -ne $script:Abaixado -and $script:Abaixado.aumid -eq $aumid) {
      $originais = [float[]]$script:Abaixado.valores
      $script:Abaixado = $null
    } elseif ($alvo.Quantidade -gt 0) {
      $originais = $alvo.Ler()
    }
    if ($fadeMs -gt 0 -and $alvo.Quantidade -gt 0) {
      Save-Backup $aumid $originais
      $alvo.Rampa($alvo.Ler(), (New-Object 'float[]' $alvo.Quantidade), $fadeMs)
    }
    $pausou = Wait-WinRt ($s.TryPauseAsync()) ([bool])
    $parou = Wait-Status $s { param($st) $st -ne 'Playing' } 1500
    # Um respiro para o app esvaziar o buffer de áudio antes de devolver o volume.
    Start-Sleep -Milliseconds 150
    if ($null -ne $originais) { $alvo.Definir($originais) }
    Remove-Backup
    if (-not ($pausou -and $parou)) { return [ordered]@{ ok = $false; erro = 'app-recusou' } }
    return [ordered]@{ ok = $true; tocava = $true }
  } finally {
    $alvo.Dispose()
  }
}

function Invoke-Tocar([string]$app, [int]$fadeMs, [double]$voltarSegundos) {
  $s = Find-Sessao $app
  if ($null -eq $s) { return [ordered]@{ ok = $false; erro = 'app-nao-encontrado' } }
  if ((Get-StatusDaSessao $s) -eq 'Playing') { return [ordered]@{ ok = $true; jaTocava = $true } }
  $aumid = $s.SourceAppUserModelId
  $alvo = Open-AudioDoApp $aumid
  try {
    $originais = $null
    if ($alvo.Quantidade -gt 0) {
      $originais = $alvo.Ler()
      if ($fadeMs -gt 0) {
        Save-Backup $aumid $originais
        $alvo.DefinirTodos(0)
      }
    }
    if ($voltarSegundos -gt 0) {
      try {
        $pos = $s.GetTimelineProperties().Position.TotalSeconds
        $novo = [Math]::Max(0, $pos - $voltarSegundos)
        $null = Wait-WinRt ($s.TryChangePlaybackPositionAsync([long]($novo * 10000000))) ([bool]) 1500
      } catch { }
    }
    $tocou = Wait-WinRt ($s.TryPlayAsync()) ([bool])
    $comecou = Wait-Status $s { param($st) $st -eq 'Playing' } 2500
    if ($null -ne $originais) {
      if ($fadeMs -gt 0 -and $comecou) { $alvo.Rampa($alvo.Ler(), $originais, $fadeMs) }
      else { $alvo.Definir($originais) }
    }
    Remove-Backup
    if (-not ($tocou -and $comecou)) { return [ordered]@{ ok = $false; erro = 'app-recusou' } }
    return [ordered]@{ ok = $true }
  } finally {
    $alvo.Dispose()
  }
}

function Invoke-Abaixar([string]$app, [int]$fadeMs, [double]$nivel) {
  $s = Find-Sessao $app
  if ($null -eq $s) { return [ordered]@{ ok = $false; erro = 'app-nao-encontrado' } }
  if ((Get-StatusDaSessao $s) -ne 'Playing') { return [ordered]@{ ok = $true; tocava = $false } }
  $aumid = $s.SourceAppUserModelId
  $alvo = Open-AudioDoApp $aumid
  try {
    if ($alvo.Quantidade -eq 0) { return [ordered]@{ ok = $false; erro = 'sem-sessao-de-audio' } }
    $originais = if ($null -ne $script:Abaixado) { [float[]]$script:Abaixado.valores } else { $alvo.Ler() }
    $script:Abaixado = @{ aumid = $aumid; valores = $originais }
    Save-Backup $aumid $originais
    $metas = New-Object 'float[]' $alvo.Quantidade
    for ($i = 0; $i -lt $metas.Length; $i++) { $metas[$i] = [float]($originais[$i] * $nivel) }
    $alvo.Rampa($alvo.Ler(), $metas, $fadeMs)
    return [ordered]@{ ok = $true; tocava = $true }
  } finally {
    $alvo.Dispose()
  }
}

function Invoke-Restaurar([string]$app, [int]$fadeMs) {
  $estado = $script:Abaixado
  if ($null -eq $estado) {
    $b = Read-Backup
    if ($null -ne $b) { $estado = @{ aumid = $b.aumid; valores = [float[]]@($b.valores | ForEach-Object { [float]$_ }) } }
  }
  if ($null -eq $estado) { return [ordered]@{ ok = $true; nada = $true } }
  $alvo = Open-AudioDoApp $estado.aumid
  try {
    if ($alvo.Quantidade -gt 0) { $alvo.Rampa($alvo.Ler(), [float[]]$estado.valores, $fadeMs) }
    $script:Abaixado = $null
    Remove-Backup
    return [ordered]@{ ok = $true }
  } finally {
    $alvo.Dispose()
  }
}

function Invoke-Diagnostico {
  $sessoes = @()
  foreach ($s in (Get-Gerente).GetSessions()) {
    $sessoes += [ordered]@{ aumid = $s.SourceAppUserModelId; status = (Get-StatusDaSessao $s) }
  }
  $audio = @()
  if ($script:TemAudio) {
    foreach ($a in [Maestro.AudioPorApp]::Listar()) {
      $audio += [ordered]@{ processo = $a.Processo; pid = $a.Pid; estado = $a.Estado; volume = $a.Ler() }
    }
  }
  return [ordered]@{
    ok       = $true
    versao   = $script:Versao
    volume   = $script:TemAudio
    sessoes  = $sessoes
    audio    = $audio
    backup   = (Test-Path $script:ArquivoBackup)
  }
}

function Invoke-Mensagem($msg) {
  $op = Get-Texto $msg 'op' ''
  $app = Get-Texto $msg 'app' 'spotify'
  $fade = [int](Get-Numero $msg 'fadeMs' 0)
  switch ($op) {
    'ola' { return Invoke-Ola }
    'listar' { return [ordered]@{ ok = $true; apps = (Get-Apps) } }
    'status' { return Invoke-Status $app }
    'pausar' { return Invoke-Pausar $app $fade }
    'tocar' { return Invoke-Tocar $app $fade (Get-Numero $msg 'voltarSegundos' 0) }
    'abaixar' { return Invoke-Abaixar $app $fade (Get-Numero $msg 'nivel' 0.2) }
    'restaurar' { return Invoke-Restaurar $app $fade }
    'diagnostico' { return Invoke-Diagnostico }
    default { return [ordered]@{ ok = $false; erro = 'comando-desconhecido' } }
  }
}

# ───────────────────────── protocolo do Chrome ─────────────────────────

function Read-Exato($fluxo, [int]$n) {
  $buf = New-Object byte[] $n
  $lidos = 0
  while ($lidos -lt $n) {
    $r = $fluxo.Read($buf, $lidos, $n - $lidos)
    if ($r -le 0) { return $null }
    $lidos += $r
  }
  return , $buf
}

function Read-Mensagem($entrada) {
  $cabecalho = Read-Exato $entrada 4
  if ($null -eq $cabecalho) { return $null }
  $tamanho = [BitConverter]::ToInt32($cabecalho, 0)
  if ($tamanho -le 0 -or $tamanho -gt 1048576) { return $null }
  $corpo = Read-Exato $entrada $tamanho
  if ($null -eq $corpo) { return $null }
  return [Text.Encoding]::UTF8.GetString($corpo) | ConvertFrom-Json
}

function Write-Mensagem($saida, $obj) {
  $json = ConvertTo-Json -InputObject $obj -Compress -Depth 6
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $saida.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
  $saida.Write($bytes, 0, $bytes.Length)
  $saida.Flush()
}

# ───────────────────────── início ─────────────────────────

try {
  Initialize-Audio
  $script:TemAudio = $true
} catch {
  Write-Log "não consegui preparar o volume por app: $($_.Exception.Message)"
}
Restore-Backup

if ($Verificar) {
  # Modo de diagnóstico para o instalador e para quem quiser conferir à mão.
  $d = Invoke-Diagnostico
  $d['apps'] = Get-Apps
  ConvertTo-Json -InputObject $d -Depth 6
  return
}

Write-Log "ajudante iniciou (v$script:Versao, pid $PID)"
$entrada = [Console]::OpenStandardInput()
$saida = [Console]::OpenStandardOutput()

# Tudo dentro deste bloco que "vazar" para a saída do PowerShell é descartado:
# a única coisa que pode chegar ao Chrome é o que Write-Mensagem escreve.
& {
  while ($true) {
    $msg = Read-Mensagem $entrada
    if ($null -eq $msg) { break }
    $id = Get-Numero $msg 'id' 0
    try {
      $resposta = Invoke-Mensagem $msg
    } catch {
      Write-Log "erro em '$($msg.op)': $($_.Exception.Message)"
      $resposta = [ordered]@{ ok = $false; erro = 'falha-interna'; detalhe = $_.Exception.Message }
    }
    $resposta['id'] = [int]$id
    Write-Mensagem $saida $resposta
  }
} | Out-Null

Restore-Backup
Write-Log 'ajudante encerrou'
