// SIS 1.0 — Voice & Dictation Transcription Router
// Mounts POST /api/voice/transcribe and GET /api/voice/status

import express from 'express';
import windowsSpeechService from '../services/windowsSpeechService.js';

export function registerVoiceTranscribeRoutes(app) {
  const router = express.Router();

  // Status check for voice engine availability
  router.get('/status', async (_req, res) => {
    const isWindows = process.platform === 'win32';
    const binaryReady = isWindows ? await windowsSpeechService.ensureBinary() : false;
    res.json({
      available: isWindows,
      platform: process.platform,
      engine: binaryReady ? 'windows-speech-native-binary' : isWindows ? 'windows-speech-powershell' : 'unsupported',
    });
  });

  // Transcribe audio endpoint
  router.post('/transcribe', express.raw({ type: ['audio/wav', 'application/octet-stream'], limit: '25mb' }), express.json({ limit: '25mb' }), async (req, res) => {
    try {
      let audioBuffer = null;

      if (Buffer.isBuffer(req.body)) {
        audioBuffer = req.body;
      } else if (req.body && typeof req.body.audioBase64 === 'string') {
        const cleanBase64 = req.body.audioBase64.replace(/^data:audio\/\w+;base64,/, '');
        if (cleanBase64.length > Math.ceil(25 * 1024 * 1024 / 3) * 4)
          return res.status(413).json({ error: 'Audio must be 25 MB or smaller.' });
        audioBuffer = Buffer.from(cleanBase64, 'base64');
        if (audioBuffer.toString('base64') !== cleanBase64)
          return res.status(400).json({ error: 'Invalid audio encoding. Record again.' });
      }

      if (!audioBuffer || audioBuffer.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'No audio data provided. Expected raw audio/wav binary or JSON with audioBase64.',
        });
      }

      const result = await windowsSpeechService.transcribeAudio(audioBuffer);
      return res.json(result);
    } catch (err) {
      console.error('[VoiceTranscribeRoute] Error:', err);
      return res.status(500).json({
        success: false,
        text: '',
        error: err.message,
      });
    }
  });

  app.use('/api/voice', router);
}

export default registerVoiceTranscribeRoutes;
