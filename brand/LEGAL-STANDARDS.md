# Legal and Compliance Standards

This document outlines the core legal principles, intellectual property protections, and privacy requirements that govern all services within the Silisleek network.

Every site, product feature, and data workflow must comply with these foundational commitments.

---

## 1. Intellectual Property and User Ownership

Our founding premise is that researchers, builders, and thinkers must retain absolute sovereignty over their creations:

1. **100% User Ownership**: Users retain full copyright, patent rights, and moral rights to all scientific preprints, hypotheses, mathematical proofs, software code, research notes, and discussions published or stored on Sleek.
2. **Zero Commercial Claim**: Silisleek claims zero proprietary ownership, zero exclusive rights, and zero commercial exploitation rights over user-generated intellectual property.
3. **Limited Operational License**: By posting publicly, users grant Silisleek only the non-exclusive, worldwide technical license strictly necessary to host, index, typeset (via KaTeX), and transmit their content to peer reviewers across the network.
4. **Permanent Data Portability**: Users have the unrestricted right to export their complete research library, notes, and citations in open, un-walled formats (standard LaTeX, BibTeX, Markdown, and JSON) at any time.

---

## 2. Privacy and Zero-Tracking Guarantee

Silisleek operates on an anti-surveillance business model. We do not monetize human attention:

1. **Zero Data Brokers**: We never sell, rent, lease, or trade personal data, research patterns, or reading histories to third-party data brokers or advertising exchanges.
2. **Zero Commercial Ad Networks**: We do not integrate Google AdSense, Meta Pixel, TikTok tracking, or commercial retargeting beacons.
3. **Local-First Data Storage**: Research drafts, active workspace tabs, and KaTeX rendering caches are stored locally on the user device via HTML5 LocalStorage and IndexedDB.
4. **Global Regulatory Compliance**:
   - **GDPR (EU)**: Full support for Article 15 (Right of Access), Article 16 (Right to Rectification), Article 17 (Right to Erasure / Right to be Forgotten), and Article 20 (Right to Data Portability).
   - **CCPA / CPRA (California)**: Strict compliance with Do Not Sell or Share My Personal Information mandates.
   - **UK Data Protection Act**: Full alignment with ICO regulatory guidance.

---

## 3. Cookie and Browser Storage Governance

All browser storage deployed across Silisleek sites must conform to the following standards:

1. **Strictly Necessary Storage**:
   - `silisleek_token` / `jwt`: Cryptographically signed authentication session token.
   - `csrf_token`: Cross-Site Request Forgery security protection.
   - These are essential for service delivery and do not require prior consent under the ePrivacy Directive.
2. **Functional Storage**:
   - `silisleek_cookie_consent`: Records user choice regarding optional storage.
   - `sleek_workspace_tabs`: Preserves open research tabs and note positions.
   - `theme_preference`: Maintains dark/obsidian visual contrast mode.
3. **Mandatory Cookie Policy Route**:
   - Every site must link to the canonical Cookie Policy at `/cookie-policy`.
   - The interactive Cookie Banner (`ConsentNotice.jsx`) must allow granular selection ("Accept All" or "Necessary Only").

---

## 4. Scientific Integrity and Acceptable Use

The network is engineered for deep focus and intellectual rigor:

1. **No Algorithmic Rage-Bait**: Feeds are chronological and topical. No algorithms are engineered to amplify outrage or provoke conflict.
2. **Academic Verification**: Peer review discussions must represent authentic intellectual inquiry. Automated bots, spam generators, and synthetic engagement loops are blocked.
3. **Respect for Peer Deliberation**: Harassment, academic fraud, identity impersonation, and intentional disruption of research rooms are grounds for immediate account suspension.

---

## 5. DMCA and Copyright Enforcement

Silisleek respects the intellectual property rights of all content creators:

- Canonical DMCA Policy is accessible at `/terms#dmca` and `/dmca`.
- Notices of alleged copyright infringement must be sent to the designated agent:
  - **Email**: `privacy@silisleek.com` or `support@silisleek.com`
  - **Subject Line**: "DMCA Takedown Notice"
- Counter-notification procedures are fully supported in accordance with 17 U.S.C. Section 512(g).
