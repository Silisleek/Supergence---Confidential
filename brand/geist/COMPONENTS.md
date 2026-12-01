# Geist Component Specifications

All components live in `client/src/components/geist/` and follow Vercel Composition Patterns (compound components, explicit variants, no boolean prop proliferation, React 19 `ref` without `forwardRef`).

1. **ClearableInput & `Cmd+K` Command Palette (`CommandPalette.jsx`)**:
   - Inline clear (`X`) button + `Escape` to clear or close.
   - Global `Cmd+K` / `Ctrl+K` listener (deduplicated) opens the modal command menu.
   - Arrow key (`↑`/`↓`) navigation, `Enter` to execute/navigate, instant filtering.
2. **Badge (`GeistBadge`)**:
   - Pill badges for lifecycle/status: `gray`, `blue`, `purple`, `amber`, `red`, `green`, `inverted`, `trial`, `turbo`.
3. **Breadcrumbs (`GeistBreadcrumbs`)**:
   - Compound `<GeistBreadcrumbs>` + `<GeistBreadcrumbs.Item>` with `/` separator and active current-page state.
4. **Browser (`GeistBrowser`)**:
   - Dark browser chrome (`aria-hidden="true"` on decorative header), 3 traffic dots, middle-truncated URL bar, and clean viewport slot.
5. **Button (`GeistButton`)**:
   - Variants: `primary` (`#ededed` on `#000000`), `secondary` (`#1a1a1a` with `gray-alpha-200` border), `tertiary` (ghost), `error`, `warning`. Sizes: `sm` (`32px`), `md` (`40px`), `lg` (`48px`).
6. **Calendar (`GeistCalendar`)**:
   - Interactive date & date-range selector with month navigation, active day highlight (`#0070f3`), range highlight (`--ds-blue-200`), Start/End inputs, `Apply ↵` trigger, and local timezone label.
7. **Checkbox (`GeistCheckbox`)**:
   - Accessible checkbox supporting `checked`, `indeterminate`, `disabled`, and double-ring focus.
8. **CodeBlock & Terminal (`GeistCodeBlock`, `GeistTerminal`)**:
   - Multi-line syntax block with filename header, language badge, line numbers, highlighted lines, and copy button.
   - Terminal shell with prompt glyph (`$`, `>`), semantic status lines (`info`, `success`, `warn`, `error`), and one-click copy.
9. **Halftone Avatar (`GeistAvatar`)**:
   - Circular dot-matrix halftone avatar with bottom-right circular status badge (`download`, `verified`, `pending`).
