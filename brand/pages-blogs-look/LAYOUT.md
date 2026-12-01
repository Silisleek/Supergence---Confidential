# Editorial & Launch Page Layout Specification

## 1. Root & Overflow Rules (Critical for Sticky Sidebar)

Any ancestor with `overflow-x: hidden` breaks `position: sticky`. All public/launch/blog pages MUST use `overflow-x: clip` on `body` and the page root:

```css
body.legal-page-active,
body.legal-page-active #root {
  overflow-y: visible !important;
  overflow-x: clip !important;
  height: auto !important;
  background: #000000 !important;
  color: #f0eff2;
}

.legal-page {
  min-height: 100vh;
  background: #000000;
  color: #f0eff2;
  overflow-x: clip;
  position: relative;
}
```

## 2. Two-Column Grid (`editorial-shell`)

- **Desktop (`>= 960px`)**: `grid-template-columns: 220px minmax(0, 720px);` centered with `gap: 4.5rem;` and top padding `8.5rem` (clears the fixed floating `SilisleekNav`).
- **Mobile (`< 960px`)**: Single column with horizontal pill TOC (`editorial-mobile-toc`) above the header.

## 3. Sticky Left Sidebar (`editorial-toc`)

- Remains fixed beside the reading column all along as the user scrolls (`position: sticky; top: 6.5rem; align-self: start;`).
- Uses `IntersectionObserver` (`rootMargin: '-18% 0px -65% 0px'`) to highlight the active section in `#ffffff` (`font-weight: 600`), while inactive items stay muted (`#787782`) and brighten to `#ede0d4` on hover.

## 4. Chrome (Header & Footer)

- **Header**: `<SilisleekNav />` floating liquid-glass capsule (`rgba(8, 9, 13, 0.72)`, `backdrop-filter: blur(24px)`, `FormMaterialLogo` + `RichButton`).
- **Footer**: `<SilisleekFooter />` on `#000000` with `VectorWordmark`, `SleekStarfieldButton`, and mandatory legal links (`/terms`, `/privacy`, `/cookie-policy`, `/compliance-audit`).
