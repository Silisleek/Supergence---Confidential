# Starter Template for New Launch & Blog Pages

Copy this pattern when creating any new product launch, announcement, blog post, or documentation page:

```jsx
import { ArrowUpRight, Check } from 'lucide-react';
import EditorialPage from '../components/EditorialPage';
import { RichButton, WordsStagger } from '../components/spell-ui';

const TOC = [
  { id: 'overview', label: '01. Overview' },
  { id: 'architecture', label: '02. Architecture' },
  { id: 'launch', label: '03. Get Started' },
];

export default function NewLaunchPage() {
  return (
    <EditorialPage
      eyebrow="PRODUCT LAUNCH // 2026"
      title={
        <WordsStagger delayMs={80} staggerMs={45} inView={false}>
          Clear, human product headline.
        </WordsStagger>
      }
      meta="Released November 2026 | Silisleek"
      toc={TOC}
    >
      <section id="overview" className="legal-section">
        <p>
          Write in Instrument Serif with direct, human language explaining what you built and why it matters.
        </p>
        <div style={{ display: 'flex', gap: '0.85rem', marginTop: '1.25rem' }}>
          <RichButton
            href="https://sleek.silisleek.com"
            variant="default"
            size="sm"
            icon={<ArrowUpRight size={14} aria-hidden="true" />}
          >
            Launch Workspace
          </RichButton>
          <RichButton href="#architecture" variant="outline" size="sm">
            Read Architecture
          </RichButton>
        </div>
      </section>

      <section id="architecture" className="legal-section">
        <h2>
          <WordsStagger inView={true}>How it works under the hood.</WordsStagger>
        </h2>
        <div className="editorial-contact-grid">
          <div className="editorial-info-card">
            <span className="editorial-info-card-label">01 / Core</span>
            <h3 style={{ margin: '0 0 0.35rem' }}>Local-First Speed</h3>
            <p style={{ margin: 0, fontSize: '1.1rem', color: '#cfcdd6' }}>
              Explain the engineering reality clearly without buzzwords.
            </p>
          </div>
        </div>
      </section>

      <section id="launch" className="legal-section">
        <div className="editorial-callout">
          <div className="editorial-callout-title">Available Today</div>
          <p>
            Ready to use immediately with zero tracking scripts and full data ownership.
          </p>
        </div>
      </section>
    </EditorialPage>
  );
}
```
