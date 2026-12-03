import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Layers, Pause, Play, TrendingUp } from 'lucide-react';
import hardwareHeroImg from '../../assets/minsakthi-hardware-hero.jpg';
import { getEffectiveReducedMotion } from '../../motion';
import type { MeasuredRect, SilkHeroLayoutMetrics } from './silkTexture';

const LazySilkHeroCanvas = lazy(() => import('./SilkHeroCanvas'));

export interface SilkHeroStageProps {
  onOpenAuth: (email?: string) => void;
}

function measurePart(sheetRect: DOMRect, root: HTMLElement, part: string): MeasuredRect | undefined {
  const el = root.querySelector<HTMLElement>(`[data-silk-part="${part}"]`);
  if (!el) return undefined;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return undefined;
  const cs = window.getComputedStyle(el);
  const parsedFontSize = parseFloat(cs.fontSize);
  const parsedLineHeight = parseFloat(cs.lineHeight);
  const parsedLetterSpacing = parseFloat(cs.letterSpacing);
  return {
    x: rect.left - sheetRect.left,
    y: rect.top - sheetRect.top,
    width: rect.width,
    height: rect.height,
    fontSize: Number.isFinite(parsedFontSize) ? parsedFontSize : undefined,
    lineHeight: Number.isFinite(parsedLineHeight) ? parsedLineHeight : undefined,
    letterSpacing: Number.isFinite(parsedLetterSpacing) ? parsedLetterSpacing : undefined,
  };
}

export const SilkHeroStage: React.FC<SilkHeroStageProps> = ({ onOpenAuth }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [isClient, setIsClient] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredControlId, setHoveredControlId] = useState<string | null>(null);

  useEffect(() => {
    setIsClient(true);
    setReducedMotion(getEffectiveReducedMotion());

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(getEffectiveReducedMotion());
    mq?.addEventListener?.('change', updateMotion);

    const observer = new MutationObserver(updateMotion);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    });

    return () => {
      mq?.removeEventListener?.('change', updateMotion);
      observer.disconnect();
    };
  }, []);

  const measureLayout = useCallback((): SilkHeroLayoutMetrics | null => {
    const sheetEl = sheetRef.current;
    if (!sheetEl) return null;
    const sheetRect = sheetEl.getBoundingClientRect();
    if (sheetRect.width <= 0 || sheetRect.height <= 0) return null;

    return {
      containerWidth: sheetRect.width,
      containerHeight: sheetRect.height,
      navbar: measurePart(sheetRect, sheetEl, 'navbar'),
      navCapabilities: measurePart(sheetRect, sheetEl, 'nav-benefits'),
      navPreview: measurePart(sheetRect, sheetEl, 'nav-preview'),
      brandTitle: measurePart(sheetRect, sheetEl, 'brand-title'),
      brandSub: measurePart(sheetRect, sheetEl, 'brand-sub'),
      statusBadge: measurePart(sheetRect, sheetEl, 'status-badge'),
      navSignIn: measurePart(sheetRect, sheetEl, 'nav-signin'),
      eyebrow: measurePart(sheetRect, sheetEl, 'eyebrow'),
      headline1: measurePart(sheetRect, sheetEl, 'headline-1'),
      headline2: measurePart(sheetRect, sheetEl, 'headline-2'),
      subtitle: measurePart(sheetRect, sheetEl, 'subtitle'),
      ctaExplore: measurePart(sheetRect, sheetEl, 'cta-explore'),
      ctaSignIn: measurePart(sheetRect, sheetEl, 'cta-signin'),
      cap1: measurePart(sheetRect, sheetEl, 'cap-1'),
      cap2: measurePart(sheetRect, sheetEl, 'cap-2'),
      cap3: measurePart(sheetRect, sheetEl, 'cap-3'),
      arch: measurePart(sheetRect, sheetEl, 'arch'),
    };
  }, []);

  const handleWebGLReady = useCallback(() => {
    setWebglReady(true);
  }, []);

  const handleWebGLFallback = useCallback(() => {
    setWebglFailed(true);
    setWebglReady(false);
    setIsDragging(false);
  }, []);

  const interactiveWebGL = isClient && !reducedMotion && !webglFailed;
  const showWebGLSurface = interactiveWebGL && webglReady;

  const hoverBind = (id: string) => ({
    onMouseEnter: () => setHoveredControlId(id),
    onMouseLeave: () => setHoveredControlId((prev) => (prev === id ? null : prev)),
    onFocus: () => setHoveredControlId(id),
    onBlur: () => setHoveredControlId((prev) => (prev === id ? null : prev)),
  });

  return (
    <section
      ref={stageRef}
      className="silk-studio-stage"
      id="overview"
      aria-label="MIN-SAKTHI Energy Intelligence Hero"
      data-dragging={isDragging ? 'true' : 'false'}
    >
      {/* ── Three.js Verlet Silk Cloth Surface (lazy-loaded on capable clients) ── */}
      {interactiveWebGL && (
        <Suspense fallback={null}>
          <LazySilkHeroCanvas
            stageRef={stageRef}
            sheetRef={sheetRef}
            pavilionImgSrc={hardwareHeroImg}
            hoveredControlId={hoveredControlId}
            isPaused={isPaused}
            isDragging={isDragging}
            onDraggingChange={setIsDragging}
            onWebGLReady={handleWebGLReady}
            onWebGLFallback={handleWebGLFallback}
            measureLayout={measureLayout}
          />
        </Suspense>
      )}

      {/* ── Semantic, Accessible Hero Sheet (1:1 synchronized DOM + Fallback) ── */}
      <div
        ref={sheetRef}
        className="silk-sheet"
        data-webgl-active={showWebGLSurface ? 'true' : 'false'}
        data-dragging={isDragging ? 'true' : 'false'}
      >
        {/* Top Suspended Masthead */}
        <header className="silk-navbar" data-silk-part="navbar">
          <nav className="silk-nav-links" aria-label="Main Navigation">
            <a
              href="#benefits"
              className="silk-nav-link silk-interactive-control"
              data-silk-part="nav-benefits"
              {...hoverBind('nav-benefits')}
            >
              Capabilities
            </a>
            <a
              href="#preview"
              className="silk-nav-link silk-interactive-control"
              data-silk-part="nav-preview"
              {...hoverBind('nav-preview')}
            >
              Preview
            </a>
          </nav>

          <a
            href="/"
            className="silk-brand silk-interactive-control"
            aria-label="MIN-SAKTHI Home"
          >
            <span className="silk-brand-title" data-silk-part="brand-title">
              MIN-SAKTHI
            </span>
            <span className="silk-brand-sub" data-silk-part="brand-sub">
              BY ISWIFTPRO ELECTRONICS
            </span>
          </a>

          <div className="silk-nav-actions">
            <div className="silk-status-pill" data-silk-part="status-badge">
              <span className="silk-status-dot" aria-hidden="true" />
              <span>Secure access</span>
            </div>

            <button
              type="button"
              onClick={() => onOpenAuth()}
              className="silk-nav-signin silk-interactive-control"
              data-silk-part="nav-signin"
              {...hoverBind('nav-signin')}
            >
              Sign In
            </button>
          </div>
        </header>

        {/* Hero Editorial Grid */}
        <div className="silk-hero-grid">
          {/* Left Editorial Column */}
          <div className="silk-hero-copy">
            <div className="silk-eyebrow" data-silk-part="eyebrow">
              INTELLIGENT ENERGY MANAGEMENT
            </div>

            <h1 className="silk-headline">
              <span className="silk-headline-line" data-silk-part="headline-1">
                Every watt counts.
              </span>
              <span className="silk-headline-italic" data-silk-part="headline-2">
                Make it smarter.
              </span>
            </h1>

            <p className="silk-subtitle" data-silk-part="subtitle">
              Monitor, understand and optimize your electricity consumption with real-time energy intelligence built for modern businesses.
            </p>

            <div className="silk-cta-row">
              <a
                href="#preview"
                className="silk-cta-primary silk-interactive-control"
                data-silk-part="cta-explore"
                {...hoverBind('cta-explore')}
              >
                Explore the Platform
              </a>

              <button
                type="button"
                onClick={() => onOpenAuth()}
                className="silk-cta-secondary silk-interactive-control"
                data-silk-part="cta-signin"
                {...hoverBind('cta-signin')}
              >
                <span>Sign In</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>

            <ul className="silk-capability-list" aria-label="Core Platform Capabilities">
              <li className="silk-capability-item" data-silk-part="cap-1">
                <span className="silk-capability-icon silk-cap-olive" aria-hidden="true">
                  <Activity className="w-3.5 h-3.5" />
                </span>
                <span>Real-time monitoring</span>
              </li>
              <li className="silk-capability-item" data-silk-part="cap-2">
                <span className="silk-capability-icon silk-cap-burgundy" aria-hidden="true">
                  <Layers className="w-3.5 h-3.5" />
                </span>
                <span>Five-channel telemetry</span>
              </li>
              <li className="silk-capability-item" data-silk-part="cap-3">
                <span className="silk-capability-icon silk-cap-espresso" aria-hidden="true">
                  <TrendingUp className="w-3.5 h-3.5" />
                </span>
                <span>Intelligent energy analytics</span>
              </li>
            </ul>
          </div>

          {/* Right Arched Energy Technology Composition */}
          <div className="silk-arch-column">
            <div className="silk-arch-wrap">
              <div className="silk-arch-frame" data-silk-part="arch">
                <img
                  src={hardwareHeroImg}
                  alt="MIN-SAKTHI Energy Intelligence V2 5-channel edge hardware node with live power and multi-channel telemetry flow"
                  className="silk-arch-image"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Studio Backdrop Hint & Motion Control */}
      <div className="silk-studio-controls">
        {interactiveWebGL ? (
          <>
            <span className="silk-studio-hint">
              {isPaused ? 'Silk simulation paused' : 'Drag anywhere on the fabric to drape'}
            </span>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="silk-motion-toggle"
              aria-label={isPaused ? 'Resume silk simulation' : 'Pause silk simulation'}
            >
              {isPaused ? (
                <>
                  <Play className="w-3 h-3" aria-hidden="true" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>
          </>
        ) : (
          <span className="silk-studio-hint">
            {reducedMotion ? 'Static editorial mode (reduced motion)' : 'Editorial silk surface'}
          </span>
        )}
      </div>
    </section>
  );
};

export default SilkHeroStage;
