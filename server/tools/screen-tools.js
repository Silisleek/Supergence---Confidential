// SIS 1.0 — Universal Screen Perception & Immediate Action Tools
// Enables ANY normal text-only or multimodal model to see everything on screen
// (windows, UI Automation controls with coordinates, spatial OCR text, 2D ASCII map)
// and take immediate mouse, keyboard, and window actions.

import screenPerception from '../services/screenPerception.js';
import { writeScreenNote, inspectScreenRegion } from '../services/screenAutopilot.js';

export const screenTools = {
  screen_see: {
    name: 'screen_see',
    description:
      'See everything currently on the user screen without needing a vision/image model. Returns screen resolution, cursor position, all visible windows, a 2D spatial ASCII map, numbered UI Automation controls with exact @(cx,cy) click coordinates, and spatial OCR text with exact @(cx,cy) coordinates.',
    parameters: {
      includeOcr: {
        type: 'boolean',
        description: 'Run full-screen spatial OCR to read text inside images, canvases, and custom UIs (default: true).',
      },
      includeUia: {
        type: 'boolean',
        description: 'Scan foreground window & taskbar UI Automation controls with bounding boxes (default: true).',
      },
      includeAsciiMap: {
        type: 'boolean',
        description: 'Include a 2D spatial ASCII layout map of windows, controls, and text (default: true).',
      },
      includeImage: {
        type: 'boolean',
        description: 'Optionally include a base64 JPEG screenshot (default: false; text-only models do not need it).',
      },
      region: {
        type: 'object',
        description: 'Optional specific screen region { x, y, width, height } to capture and inspect.',
      },
    },
    required: [],
    execute: async (args = {}) => {
      const result = await screenPerception.perceiveScreen({
        includeOcr: args.includeOcr !== false,
        includeUia: args.includeUia !== false,
        includeAsciiMap: args.includeAsciiMap !== false,
        includeImage: args.includeImage === true,
        region: args.region || null,
      });
      if (!result.success) return result;
      return {
        success: true,
        elapsedMs: result.elapsedMs,
        screen: result.screen,
        cursor: result.cursor,
        windowCount: result.windows?.length || 0,
        controlCount: result.controls?.length || 0,
        ocrCount: result.ocrLines?.length || 0,
        view: result.modelView,
        ...(result.imageJpeg ? { imageJpeg: result.imageJpeg } : {}),
      };
    },
  },

  screen_act: {
    name: 'screen_act',
    description:
      'Immediately perform a mouse, keyboard, or window action on the live desktop and (by default) return the updated screen view in the same call. Use coordinates @(cx,cy) from screen_see.',
    parameters: {
      action: {
        type: 'string',
        description:
          'Action to execute: "click", "double_click", "right_click", "move", "drag", "scroll", "type", "hotkey", "focus_window", "window_action", or "launch_app".',
      },
      x: { type: 'number', description: 'Target X screen coordinate for mouse actions.' },
      y: { type: 'number', description: 'Target Y screen coordinate for mouse actions.' },
      toX: { type: 'number', description: 'Destination X coordinate for "drag".' },
      toY: { type: 'number', description: 'Destination Y coordinate for "drag".' },
      delta: { type: 'number', description: 'Scroll wheel notches for "scroll" (negative = down, positive = up).' },
      text: {
        type: 'string',
        description: 'Text to type for "type", or sub-action ("maximize","minimize","restore","left","right","close") for "window_action".',
      },
      enter: { type: 'boolean', description: 'Press Enter after typing (default: false).' },
      keys: {
        type: 'array',
        items: { type: 'string' },
        description: 'Key combo for "hotkey", e.g. ["ctrl","c"], ["alt","tab"], ["enter"], ["ctrl","l"].',
      },
      windowTitle: {
        type: 'string',
        description: 'Window title or app name substring for "focus_window" or "window_action".',
      },
      target: {
        type: 'string',
        description: 'Executable, file, or URL to launch for "launch_app" (e.g. "notepad", "calc", "https://example.com").',
      },
      settleMs: {
        type: 'number',
        description: 'Milliseconds to wait after acting before reading updated screen (default: 120).',
      },
      seeAfter: {
        type: 'boolean',
        description: 'Return updated screen perception immediately after acting (default: true).',
      },
    },
    required: ['action'],
    execute: async (args = {}) => {
      const res = await screenPerception.actOnScreen(args);
      if (!res.success) return res;
      return {
        success: true,
        action: res.action,
        message: res.message,
        ...(res.screenAfter?.success ? { screenAfter: res.screenAfter.modelView } : {}),
      };
    },
  },

  screen_write: {
    name: 'screen_write',
    description:
      'Write a message directly on the user screen (non-intrusive overlay) that automatically disappears after the set duration in milliseconds.',
    parameters: {
      text: { type: 'string', description: 'Message text to display on screen for the user to read.' },
      title: { type: 'string', description: 'Optional short header (default: "Supergence").' },
      durationMs: {
        type: 'number',
        description: 'How long in milliseconds before the message automatically disappears (1000-30000, default: 5000).',
      },
      position: {
        type: 'string',
        description: 'Screen corner/edge: "top-right" (default), "top-center", "bottom-right", or "top-left".',
      },
    },
    required: ['text'],
    execute: async (args = {}) => writeScreenNote(args),
  },

  screen_inspect_region: {
    name: 'screen_inspect_region',
    description:
      'Capture a screenshot of a specific part of the screen { x, y, width, height }, inspect it with the configured default model, and reply.',
    parameters: {
      x: { type: 'number', description: 'Left X coordinate of the region.' },
      y: { type: 'number', description: 'Top Y coordinate of the region.' },
      width: { type: 'number', description: 'Width of the region in pixels.' },
      height: { type: 'number', description: 'Height of the region in pixels.' },
      question: { type: 'string', description: 'What to read, check, or answer about this part of the screen.' },
      writeToScreen: { type: 'boolean', description: 'Display the reply on screen automatically (default: true).' },
      durationMs: { type: 'number', description: 'Auto-dismiss time in ms if writeToScreen is true (default: 7000).' },
    },
    required: ['x', 'y', 'width', 'height'],
    execute: async (args = {}) => inspectScreenRegion(args),
  },
};
