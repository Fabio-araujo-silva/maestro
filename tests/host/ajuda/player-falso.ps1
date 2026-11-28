# Player de mentira para os testes do ajudante: toca um WAV silencioso com o
# MediaPlayer do Windows, que aparece nos controles de mídia do sistema como
# um app qualquer (igual ao Spotify, para o ajudante).
param([Parameter(Mandatory)][string]$Arquivo, [int]$Segundos = 120)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Playback.MediaPlayer, Windows.Media, ContentType = WindowsRuntime]
$null = [Windows.Media.Core.MediaSource, Windows.Media.Core, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$player = New-Object Windows.Media.Playback.MediaPlayer
$player.Source = [Windows.Media.Core.MediaSource]::CreateFromUri([Uri]$Arquivo)
$player.IsLoopingEnabled = $true
$player.CommandManager.IsEnabled = $true
$player.Play()
[Console]::Out.WriteLine('tocando')
[Console]::Out.Flush()
$fim = (Get-Date).AddSeconds($Segundos)
while ((Get-Date) -lt $fim) {
  [Console]::Out.WriteLine("estado " + $player.PlaybackSession.PlaybackState)
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 500
}
