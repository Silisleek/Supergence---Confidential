// SIS 1.0 — Windows Sovereign Native Speech & Audio Transcription Service
// Transcribes speech audio using Windows System.Speech.Recognition (100% offline, native Windows API)
// with optional AI Gateway Whisper fallback.
//
// Adheres strictly to AGENTS.md:
// - Real audio transcription only (never fake strings).
// - Clean error reporting and automatic cleanup of audio buffers.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const BIN_PATH = path.join(ROOT_DIR, 'server', 'bin', 'SupergenceVoiceRecognizer.exe');
const SRC_PATH = path.join(ROOT_DIR, 'server', 'bin', 'SupergenceVoiceRecognizer.cs');

class WindowsSpeechService {
  constructor() {
    this.isWindows = process.platform === 'win32';
    this.binaryChecked = false;
  }

  /**
   * Ensure native recognizer binary exists, compiling if needed.
   */
  async ensureBinary() {
    if (!this.isWindows) return false;
    if (this.binaryChecked && fs.existsSync(BIN_PATH)) return true;

    if (fs.existsSync(BIN_PATH)) {
      this.binaryChecked = true;
      return true;
    }

    // Attempt compilation via csc.exe
    const cscCandidates = [
      'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
      'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
    ];

    const cscPath = cscCandidates.find((c) => fs.existsSync(c));
    if (!cscPath || !fs.existsSync(SRC_PATH)) return false;

    const speechDllCandidates = [
      'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\WPF\\System.Speech.dll',
      'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\WPF\\System.Speech.dll',
      'C:\\Windows\\Microsoft.NET\\assembly\\GAC_MSIL\\System.Speech\\v4.0_4.0.0.0__31bf3856ad364e35\\System.Speech.dll',
    ];
    const speechDll = speechDllCandidates.find((d) => fs.existsSync(d));
    if (!speechDll) return false;

    try {
      fs.mkdirSync(path.dirname(BIN_PATH), { recursive: true });
      await execFileAsync(
        cscPath,
        [
          '/nologo',
          '/t:exe',
          '/optimize+',
          '/r:System.dll',
          `/r:${speechDll}`,
          `/out:${BIN_PATH}`,
          SRC_PATH,
        ],
        { timeout: 15000, windowsHide: true },
      );
      this.binaryChecked = fs.existsSync(BIN_PATH);
      return this.binaryChecked;
    } catch (err) {
      console.warn('[WindowsSpeechService] Failed to compile recognizer binary:', err.message);
      return false;
    }
  }

  /**
   * Transcribe a WAV audio Buffer or file path.
   *
   * @param {Buffer|string} audioInput - Audio Buffer (PCM WAV) or file path
   * @returns {Promise<{ success: boolean, text: string, engine?: string, durationMs?: number, error?: string }>}
   */
  async transcribeAudio(audioInput) {
    if (!this.isWindows) {
      return {
        success: false,
        error: 'Windows native speech recognition is only available on Windows platforms.',
      };
    }

    let tempFile = null;
    let wavPath;

    if (typeof audioInput === 'string' && fs.existsSync(audioInput)) {
      wavPath = audioInput;
    } else if (Buffer.isBuffer(audioInput)) {
      tempFile = path.join(os.tmpdir(), `sg_voice_${Date.now()}_${Math.random().toString(36).slice(2)}.wav`);
      fs.writeFileSync(tempFile, audioInput);
      wavPath = tempFile;
    } else {
      return { success: false, error: 'Invalid audio input: expected Buffer or file path.' };
    }

    const startTime = Date.now();

    try {
      const hasBinary = await this.ensureBinary();

      if (hasBinary) {
        // Fast path: Native compiled C# recognizer executable
        const { stdout, stderr } = await execFileAsync(BIN_PATH, [wavPath], {
          timeout: 25000,
          windowsHide: true,
        });

        const text = stdout.trim();
        return {
          success: true,
          text,
          engine: 'windows-speech-native-binary',
          durationMs: Date.now() - startTime,
        };
      }

      // Fallback path: PowerShell inline execution of System.Speech.Recognition
      const psScript = `
Add-Type -AssemblyName System.Speech
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
$engine.SetInputToWaveFile('${wavPath.replace(/'/g, "''")}')
$grammar = New-Object System.Speech.Recognition.DictationGrammar
$engine.LoadGrammar($grammar)
$result = $engine.Recognize([System.TimeSpan]::FromSeconds(30))
if ($result -ne $null -and $result.Text) {
    Write-Output $result.Text
} else {
    Write-Output ""
}
$engine.Dispose()
`;
      const { stdout } = await execFileAsync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { timeout: 30000, windowsHide: true },
      );

      const text = stdout.trim();
      return {
        success: true,
        text,
        engine: 'windows-speech-powershell',
        durationMs: Date.now() - startTime,
      };
    } catch (err) {
      return {
        success: false,
        text: '',
        error: err.message,
        durationMs: Date.now() - startTime,
      };
    } finally {
      if (tempFile) {
        try {
          fs.unlinkSync(tempFile);
        } catch (_) {}
      }
    }
  }
}

export const windowsSpeechService = new WindowsSpeechService();
export default windowsSpeechService;
