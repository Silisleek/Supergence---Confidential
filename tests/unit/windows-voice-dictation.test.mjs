import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import windowsSpeechService from '../../server/services/windowsSpeechService.js';

const execFileAsync = promisify(execFile);

describe('Sovereign Windows Voice & Dictation Engine', () => {
  it('detects Windows platform and native speech recognizer binary', async () => {
    if (process.platform !== 'win32') {
      return; // Windows only release
    }

    const ready = await windowsSpeechService.ensureBinary();
    assert.strictEqual(ready, true, 'SupergenceVoiceRecognizer.exe should be ready and compiled on Windows');
  });

  it('transcribes WAV audio buffer with Windows native System.Speech', async () => {
    if (process.platform !== 'win32') {
      return;
    }

    const wavPath = path.join(os.tmpdir(), `test_dictation_${Date.now()}.wav`);
    const psScript = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SetOutputToWaveFile('${wavPath.replace(/\\/g, '\\\\')}')
$s.Speak('Supergence autonomous dictation test')
$s.Dispose()
`;
    await execFileAsync('powershell', ['-NoProfile', '-Command', psScript]);
    const wavBuffer = fs.readFileSync(wavPath);
    try { fs.unlinkSync(wavPath); } catch (_) {}

    const result = await windowsSpeechService.transcribeAudio(wavBuffer);
    assert.strictEqual(result.success, true);
    assert.ok(typeof result.text === 'string');
    assert.ok(result.text.length > 0, 'Transcription text should not be empty');
    assert.ok(
      result.text.toLowerCase().includes('dictation') ||
      result.text.toLowerCase().includes('test') ||
      result.text.toLowerCase().includes('autonomous'),
      `Transcribed text "${result.text}" should match spoken phrase`
    );
    assert.strictEqual(result.engine, 'windows-speech-native-binary');
  });

  it('handles empty audio gracefully without throwing', async () => {
    if (process.platform !== 'win32') return;

    // 100ms of silence
    const sampleRate = 16000;
    const numSamples = sampleRate * 0.1;
    const buffer = Buffer.alloc(44 + numSamples * 2);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + numSamples * 2, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(numSamples * 2, 40);

    const result = await windowsSpeechService.transcribeAudio(buffer);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.text, '');
  });
});
