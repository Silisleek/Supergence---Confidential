# Universal Site Necessities

Every website, micro-application, portal, and subdomain across the Silisleek ecosystem (including `silisleek.com`, `sleek.silisleek.com`, `domains.silisleek.com`, and future research surfaces) must implement the following mandatory architectural and legal requirements.

No public site may be launched without satisfying this complete checklist.

---

## 1. Mandatory Legal Suite

Every site must provide accessible, dedicated routes for all core legal frameworks.

### The Required Legal Routes

| Legal Document | Canonical URL | Accepted Redirect Aliases | Core Purpose |
| --- | --- | --- | --- |
| **Terms and Conditions** | `/terms` | `/terms-conditions`, `/termsofservice` | Enforces user ownership of intellectual property (theories, code, preprints), zero platform liability, and acceptable use. |
| **Privacy Policy** | `/privacy` | `/privacy-policy` | Discloses zero-sale of personal data, zero commercial advertising networks, local-first storage, and GDPR / CCPA rights. |
| **Cookie Policy** | `/cookie-policy` | `/cookies` | Categorizes essential vs functional storage, discloses zero third-party marketing beacons, and details consent management. |
| **Security and Compliance** | `/compliance-audit` | `/security`, `/compliance` | Cryptographic privacy, edge encryption, and zero-knowledge workspace guarantees. |
| **Contact and Support** | `/contact` | `/contact-us`, `/support` | Direct contact channels (`support@silisleek.com`, `privacy@silisleek.com`) and founder desk. |

### The Cookie Consent Banner Requirement

- Component: `ConsentNotice.jsx` (CookieBanner).
- Must appear on initial visit across all public surfaces until acknowledged.
- Options: "Accept All" and "Necessary Only".
- Must link directly to `/cookie-policy`.
- Must store status in `localStorage` under key `silisleek_cookie_consent`.

---

## 2. Universal Header and Navigation Blueprint

Every public site header must maintain visual consistency with the Silisleek brand:

1. **Brand Identity**:
   - Left-aligned Silisleek logo emblem or wordmark.
   - Links directly to `https://silisleek.com` or platform root.
2. **Primary Navigation Links**:
   - Clean, uncluttered link group styled in `--sg-font-ui` (Plus Jakarta Sans / Instrument Sans).
   - Must include: Platform (`https://sleek.silisleek.com`), Research / Focuses, Interactive Demo, Releases / Dispatches, and About.
3. **Persistent Primary CTA**:
   - Must use the compact Spell UI `RichButton` (size `sm` or `xs`, variant `default` or `amber`).
   - Standard label: `Enter Sleek` or `Launch Sleek`.
4. **Visual Style**:
   - Frosted glass or dark obsidian background with subtle bottom hairline `1px solid rgba(255, 255, 255, 0.08)`.
   - Fixed or sticky positioning with smooth backdrop blur.

---

## 3. Universal Footer Blueprint

Every public site must terminate with an architectural footer containing the full directory and mandatory legal row.

### Four-Column Directory Structure

- **Column 01 (Systems / Platform)**: Sleek Workspace, Research Canvas, Interactive Demo, Recent Shipments.
- **Column 02 (Research & Dispatches)**: Dispatches and Papers, Latest Launches, Frontier Hypotheses, Architecture Comparisons.
- **Column 03 (Tools & Architecture)**: Workspace Hub, LaTeX Studio, Preprint Engine, Pricing Tiers.
- **Column 04 (Institution & Legal)**: About Silisleek, Terms and Conditions, Privacy Policy, Cookie Policy, Security and Compliance, Contact.

### Mandatory Legal Row

At the very bottom of the footer, a distinct horizontal row must display:
- Direct links: `Terms` (`/terms`), `Privacy` (`/privacy`), `Cookie Policy` (`/cookie-policy`), `Security` (`/compliance-audit`).
- Human copyright notice: `© 2026 SILISLEEK. Crafted with care by Akshan Sharma and the Silisleek community.`

---

## 4. Mandatory SEO, Meta, and Head Tags

Every HTML page or React route must include valid document head metadata:

### Standard Head Metadata (React 19 Native Tags)

```jsx
{/* Primary Meta */}
<title>{PageTitle} | Silisleek</title>
<meta name="description" content="{Concise human-written description under 160 characters}" />
<meta name="keywords" content="silisleek, sleek, intellectual network, preprints, research workspace" />
<link rel="canonical" href="https://silisleek.com{CanonicalPath}" />

{/* Open Graph (Facebook / LinkedIn) */}
<meta property="og:type" content="website" />
<meta property="og:url" content="https://silisleek.com{CanonicalPath}" />
<meta property="og:title" content="{PageTitle} | Silisleek" />
<meta property="og:description" content="{Description}" />
<meta property="og:image" content="https://silisleek.com/silisleekone.png" />

{/* Twitter Card */}
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:url" content="https://silisleek.com{CanonicalPath}" />
<meta name="twitter:title" content="{PageTitle} | Silisleek" />
<meta name="twitter:description" content="{Description}" />
<meta name="twitter:image" content="https://silisleek.com/silisleekone.png" />
```

---

## 5. Security and Edge Ingress Standards

Silisleek operates entirely on Cloudflare edge infrastructure. Every site must adhere to:

1. **Zero Open Ports**: Ingress routes exclusively through Cloudflare Tunnel (`cloudflared`). Origin servers have zero open incoming ports.
2. **Zero Third-Party Advertising Trackers**: Never inject external tracking tags (Google Tag Manager, Facebook Pixel, TikTok, Hotjar).
3. **Edge Security Headers**:
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: SAMEORIGIN`
   - `Referrer-Policy: strict-origin-when-cross-origin`

---

## 6. Accessibility and Human Performance

1. **Contrast Ratio**: Body text and headlines must exceed WCAG AA contrast (minimum 4.5:1 against the obsidian background).
2. **Keyboard Navigation**: All interactive elements (buttons, links, spread selectors) must provide a visible focus ring (`outline: 2px solid var(--ah-champagne)`).
3. **Reduced Motion**: All animations (`WordsStagger`, video autoplay, book rotation) must respect `@media (prefers-reduced-motion: reduce)`.
4. **Semantic HTML**: Always use `<header>`, `<main>`, `<section>`, `<article>`, `<nav>`, and `<footer>` landmarks.
