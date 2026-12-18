$ErrorActionPreference = 'Stop'

if (-not $env:LOCALAPPDATA -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
  throw 'Supergence Live speech setup requires Windows x64.'
}

$speechDirectory = Join-Path $env:LOCALAPPDATA 'Supergence/LiveSpeech'
$modelName = 'ggml-base.en-q5_1.bin'
$modelHash = '4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f'
$archiveHash = 'b07ea0b1b4115a38e1a7b07debf581f0b77d999925f8acb8f39d322b0ba0a822'
$staging = Join-Path ([IO.Path]::GetTempPath()) ('supergence-speech-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $staging

function Get-VerifiedSpeechFile($url, $destination, $sha256) {
  & curl.exe --fail --location --silent --show-error --output $destination $url
  if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $destination).Hash -ne $sha256) {
    throw "Speech download could not be verified: $url"
  }
}

try {
  $archive = Join-Path $staging 'whisper.zip'
  $extracted = Join-Path $staging 'windows'
  $model = Join-Path $staging $modelName
  Get-VerifiedSpeechFile 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.6/whisper-bin-x64.zip' $archive $archiveHash
  Get-VerifiedSpeechFile "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$modelName" $model $modelHash
  Expand-Archive -LiteralPath $archive -DestinationPath $extracted

  $cli = Get-ChildItem -LiteralPath $extracted -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
  if (-not $cli) { throw 'The Whisper package did not contain whisper-cli.exe.' }
  $null = New-Item -ItemType Directory -Path $speechDirectory -Force
  Get-ChildItem -LiteralPath $cli.DirectoryName -File |
    Where-Object { $_.Name -eq 'whisper-cli.exe' -or $_.Extension -eq '.dll' } |
    Copy-Item -Destination $speechDirectory -Force
  Copy-Item -LiteralPath $model -Destination $speechDirectory -Force
  Write-Output "Supergence Live speech installed in $speechDirectory"
} finally {
  $resolved = (Resolve-Path -LiteralPath $staging).ProviderPath
  if ($resolved -eq [IO.Path]::GetFullPath($staging)) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
