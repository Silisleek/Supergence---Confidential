# Vercel Geist Design System & Engineering Practices

This folder stores the complete Vercel **Geist Design System** reference, tokens, component specifications, and **Vercel Engineering React / Composition Skills** for all new Silisleek sites, launch pages, blogs, and documentation.

## Core Philosophy

1. **Achromatic Precision on `#000000`**:
   - `--ds-background-100`: `#000000` (primary page canvas in dark mode).
   - `--ds-background-200`: `#0a0a0a` (subtle secondary surface).
   - Solid grays (`--ds-gray-100` to `--ds-gray-1000`) for text, icons, and solid fills.
   - Alpha grays (`--ds-gray-alpha-100` to `--ds-gray-alpha-1000`) for layered borders, translucent surfaces, and shadows.
2. **Materials Over Ad-Hoc Shadows**:
   - Use layered material classes (`base`, `small`, `medium`, `large`, `tooltip`, `menu`, `modal`, `fullscreen`) instead of hand-tuned box-shadows.
3. **Double-Ring Focus Pattern**:
   - `--ds-focus-ring: 0 0 0 2px var(--ds-background-100), 0 0 0 4px var(--ds-focus-color);`
4. **Cmd+K First Navigation**:
   - Every new site and documentation hub prioritizes `<CommandPalette />` (`Cmd+K` / `Ctrl+K`) powered by `<ClearableInput />` for instant keyboard-first navigation.

## Files in `brand/geist/`

- [COLORS-AND-MATERIALS.md](./COLORS-AND-MATERIALS.md): Color scales, background hierarchy, double-ring focus, and material elevation presets.
- [COMPONENTS.md](./COMPONENTS.md): Specifications for `Badge`, `Breadcrumbs`, `Browser`, `Button`, `Calendar`, `Checkbox`, `ClearableInput` (`Cmd+K`), `CodeBlock`, `Terminal`, and halftone `Avatar`.
- [VERCEL-PRACTICES.md](./VERCEL-PRACTICES.md): Distilled rules from `vercel-react-best-practices` and `vercel-composition-patterns`.
- [geist.css](./geist.css): Canonical `--ds-*` CSS custom properties and material utility classes.
