# Vercel React & Composition Practices

Saved from Vercel Engineering skills (`vercel-react-best-practices` and `vercel-composition-patterns`) for all Silisleek frontend code.

## 1. React Performance (`vercel-react-best-practices`)

- **Eliminate Waterfalls**: Run independent async operations via `Promise.all()`; defer `await` into branches where actually needed.
- **Bundle Size**: Import icons and components directly (`import { Search } from 'lucide-react'`) rather than pulling entire libraries; lazy-load heavy modals or routes when appropriate.
- **Client Events & Storage**:
  - Deduplicate global listeners (e.g., single `keydown` handler for `Cmd+K`).
  - Use `{ passive: true }` for scroll listeners.
  - Version and minimize `localStorage` payloads.
- **Re-render Discipline**:
  - Derive state during render instead of syncing with `useEffect`.
  - Use functional `setState(prev => ...)` for stable callbacks.
  - Use `startTransition` for non-urgent search/filter updates.
  - Never define nested components inside render functions.
- **Rendering & JS**:
  - Use explicit ternaries (`cond ? <A /> : null`) instead of `&&` with numbers/strings.
  - Use `Set` / `Map` for `O(1)` lookups and return early from functions.

## 2. Component Architecture (`vercel-composition-patterns`)

- **Avoid Boolean Prop Proliferation**: Do not add 6 boolean flags (`isPrimary`, `isGhost`, `isPill`, `isSmall`); use explicit `variant` and `size` props or compound subcomponents.
- **Compound Components**: Use shared Context for multi-part widgets (`GeistBreadcrumbs` + `GeistBreadcrumbs.Item`).
- **Children Over Render Props**: Compose UI through `children` rather than `renderHeader` / `renderFooter` props.
- **React 19**: Pass `ref` directly as a prop without `forwardRef`; prefer `use()` when reading context conditionally.
