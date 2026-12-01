# Geist Colors, Typography & Materials

## 1. Background Hierarchy

- `--ds-background-100: #000000`: Primary page background and resting card base.
- `--ds-background-200: #0a0a0a`: Subtle secondary container or code/terminal backdrop.

## 2. Neutral & Alpha Gray Scales (Dark Theme)

- **Solid Grays** (text, icons, solid fills):
  - `--ds-gray-100: #1a1a1a` (component default background)
  - `--ds-gray-200: #1f1f1f` (hover background)
  - `--ds-gray-300: #292929` (active background)
  - `--ds-gray-400: #2e2e2e` (default border)
  - `--ds-gray-500: #454545` (hover border)
  - `--ds-gray-600: #525252` (strong border)
  - `--ds-gray-700: #737373` (muted UI / icons)
  - `--ds-gray-800: #8f8f8f` (placeholder / secondary icon)
  - `--ds-gray-900: #a1a1a1` (secondary text)
  - `--ds-gray-1000: #ededed` (high-contrast primary text)
- **Alpha Grays** (translucent borders and layered surfaces):
  - `--ds-gray-alpha-100: rgba(255, 255, 255, 0.06)`
  - `--ds-gray-alpha-200: rgba(255, 255, 255, 0.09)`
  - `--ds-gray-alpha-400: rgba(255, 255, 255, 0.14)`
  - `--ds-gray-alpha-600: rgba(255, 255, 255, 0.24)`

## 3. Semantic Accents

- **Blue** (selection, focus ring, active calendar day): `--ds-blue-700: #0070f3`, `--ds-blue-600: #3291ff`, `--ds-blue-200: rgba(0, 112, 243, 0.16)`
- **Green / Teal** (verified / success): `--ds-green-700: #45a557`, `--ds-green-200: rgba(69, 165, 87, 0.16)`
- **Amber** (warning / trial): `--ds-amber-700: #ffb224`, `--ds-amber-200: rgba(255, 178, 36, 0.16)`
- **Red** (error / destructive): `--ds-red-700: #e5484d`, `--ds-red-200: rgba(229, 72, 77, 0.16)`
- **Purple** (new / turbo): `--ds-purple-700: #8e4ec6`, `--ds-purple-200: rgba(142, 78, 198, 0.16)`

## 4. Double-Ring Focus Pattern

```css
--ds-focus-color: #3291ff;
--ds-focus-ring: 0 0 0 2px var(--ds-background-100), 0 0 0 4px var(--ds-focus-color);
```

## 5. Materials (Elevation Layers)

| Material | Radius | Border / Shadow | Usage |
| --- | --- | --- | --- |
| `base` | `8px` | `0 0 0 1px var(--ds-gray-alpha-200)` | Resting cards & panels |
| `small` | `8px` | `0 0 0 1px var(--ds-gray-alpha-200), 0 2px 4px rgba(0,0,0,0.4)` | Raised badges & controls |
| `medium` | `12px` | `0 0 0 1px var(--ds-gray-alpha-200), 0 4px 12px rgba(0,0,0,0.5)` | Interactive stages |
| `large` | `12px` | `0 0 0 1px var(--ds-gray-alpha-200), 0 8px 24px rgba(0,0,0,0.6)` | Browser frames & windows |
| `tooltip` | `6px` | `0 0 0 1px var(--ds-gray-alpha-400), 0 4px 12px rgba(0,0,0,0.6)` | Floating tooltips |
| `menu` | `12px` | `0 0 0 1px var(--ds-gray-alpha-400), 0 12px 32px rgba(0,0,0,0.75)` | Dropdowns & calendar popovers |
| `modal` | `14px` | `0 0 0 1px var(--ds-gray-alpha-400), 0 24px 64px rgba(0,0,0,0.85)` | `Cmd+K` Command Palette & dialogs |

## 6. Typography

- **Geist Sans**: UI, headings (`h1` to `h4`), controls, tight tracking (`-0.02em` to `-0.04em`).
- **Geist Mono**: Terminal commands, SHA-256 hashes, code blocks, keyboard shortcut `<Kbd>`.
- **Instrument Serif** (Silisleek Editorial pairing): Long-form reading prose, abstracts, and founder notes.
