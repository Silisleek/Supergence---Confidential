/**
 * Supergence — Sovereign Kernel Bootstrap
 * All engine subsystems are encrypted with AES-256-GCM.
 * Decryption occurs exclusively in volatile RAM.
 */
import './security/loader-hook.js';

const { default: conversations } = await import('./conversations.js');
const { installConversationVectors } = await import('./memory/conversation-vectors.js');

installConversationVectors(conversations);
await import('./kernel.js');
