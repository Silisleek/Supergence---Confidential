const { execFile } = require('node:child_process');
const { mkdtemp, rm, rmdir, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { windowsRequest } = require('./native.cjs');

const execute = promisify(execFile);
const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$convertTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
  $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters().Length -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name.StartsWith('IAsyncOperation')
} | Select-Object -First 1
function Receive-WinRT($operation, [type]$resultType) {
  $task = $convertTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
  return $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { exit 12 }
$image = Receive-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:SG_LIVE_OCR_IMAGE)) ([Windows.Storage.StorageFile])
$stream = Receive-WinRT ($image.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
  $decoder = Receive-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Receive-WinRT ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap])
  try {
    $result = Receive-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    [Console]::WriteLine(($result.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine)
  } finally { $bitmap.Dispose() }
} finally { $stream.Dispose() }
`;
const encodedScript = Buffer.from(script, 'utf16le').toString('base64');

async function readWindowsText(jpeg, signal) {
  const native = await windowsRequest({ op: 'ocr', text: jpeg }, signal).result;
  if (native.ok || signal.aborted) return native;
  let folder;
  let image;
  try {
    folder = await mkdtemp(path.join(tmpdir(), 'sg-live-ocr-'));
    image = path.join(folder, 'window.jpg');
    await writeFile(image, Buffer.from(jpeg, 'base64'), { signal, mode: 0o600 });
    const { SystemRoot, WINDIR, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA } = process.env;
    const executable = path.join(SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await execute(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodedScript], {
      env: { SystemRoot, WINDIR, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA, SG_LIVE_OCR_IMAGE: image },
      windowsHide: true, signal, timeout: 9000, maxBuffer: 65536,
    });
    return { ok: true, text: stdout.trim().slice(0, 3000) };
  } catch (error) {
    return {
      ok: false,
      message: error.code === 12
        ? 'Windows text recognition has no installed language.'
        : 'Windows couldn’t read this image.',
    };
  } finally {
    if (image) await rm(image, { force: true }).catch(() => {});
    if (folder) await rmdir(folder).catch(() => {});
  }
}

module.exports = { readWindowsText };
