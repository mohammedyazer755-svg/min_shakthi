import React, { useState, useCallback } from 'react';
import { ArrowRight, Activity, ShieldCheck, Zap, BarChart3, ChevronRight } from 'lucide-react';
import { SilkHeroStage } from '../components/SilkHero';
import { AuthModal } from '../components/Auth/AuthModal';
import './LandingPage.css';

export interface LandingPageProps {
  onSignIn?: (prefillEmail?: string) => void;
  onSuccess?: () => void;
  initialAuthOpen?: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onSuccess,
  initialAuthOpen = false,
}) => {
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(initialAuthOpen);
  const [prefillEmail, setPrefillEmail] = useState('admin@minsakthi.local');

  const handleCloseAuth = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const handleOpenAuth = useCallback(
    (email = 'admin@minsakthi.local') => {
      setPrefillEmail(email);
      setIsAuthModalOpen(true);
      if (onSignIn) onSignIn(email);
    },
    [onSignIn]
  );

  const channels = [
    { slot: 'CH01', name: 'Main Phase A', status: 'Sign in to view', voltage: '— V', current: '— A' },
    { slot: 'CH02', name: 'Chiller Compressors', status: 'Sign in to view', voltage: '— V', current: '— A' },
    { slot: 'CH03', name: 'Server Rack Feed A', status: 'Sign in to view', voltage: '— V', current: '— A' },
    { slot: 'CH04', name: 'HVAC Air Handlers', status: 'Sign in to view', voltage: '— V', current: '— A' },
    { slot: 'CH05', name: 'Emergency Backup Inverter', status: 'Sign in to view', voltage: '— V', current: '— A' },
  ];

  const benefits = [
    {
      icon: Zap,
      badge: '01 / PRECISION',
      title: 'Sub-Second Edge Precision',
      desc: '5-channel electrical tracking with CRC32 integrity framing and cadence-aware freshness. Discards retained broker silence without false online claims.',
    },
    {
      icon: BarChart3,
      badge: '02 / REPORTING',
      title: 'Auditable Civil Reporting',
      desc: 'Deterministic energy aggregation bounded in civil timezones (Asia/Kolkata). Continuous gap and counter reset tracking with zero unverified billing claims.',
    },
    {
      icon: ShieldCheck,
      badge: '03 / RELIABILITY',
      title: 'Resilient Mission Control',
      desc: 'Persistent disk-buffered spooling with SQLite/Postgres reconciliation, multi-tenant site isolation, and real-time socket diagnostics.',
    },
  ];

  return (
    <div className="landing-container landing-silk-root">
      {/* ── Suspended Silk Sheet Hero (Interactive WebGL Verlet Cloth + Synced DOM) ── */}
      <SilkHeroStage onOpenAuth={handleOpenAuth} />

      {/* ── Editorial Cream Transition Band: Capabilities & Engineering Pillars ── */}
      <main className="landing-editorial-body">
        <section className="landing-section" id="benefits" aria-labelledby="benefits-heading">
          <div className="landing-section-header">
            <div className="landing-section-title-wrap">
              <span className="landing-section-tag">
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ENGINEERING PILLARS</span>
              </span>
              <h2 id="benefits-heading" className="landing-section-heading">
                Designed for Mission-Critical <em>Clarity</em>
              </h2>
            </div>
            <p className="landing-section-lead">
              Built around verifiable electrical telemetry, deterministic timekeeping, and resilient edge-to-cloud ingestion.
            </p>
          </div>

          <div className="landing-benefits-grid">
            {benefits.map((b) => {
              const Icon = b.icon;
              return (
                <article key={b.title} className="landing-benefit-card">
                  <div className="landing-benefit-top">
                    <div className="landing-benefit-icon">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span className="landing-benefit-badge">{b.badge}</span>
                  </div>
                  <h3 className="landing-benefit-title">{b.title}</h3>
                  <p className="landing-benefit-desc">{b.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* ── Honest Non-Operational Workspace Preview ── */}
        <section className="landing-section landing-section-ruled" id="preview" aria-labelledby="preview-heading">
          <div className="landing-section-header">
            <div className="landing-section-title-wrap">
              <span className="landing-section-tag">WORKSPACE PREVIEW</span>
              <h2 id="preview-heading" className="landing-section-heading">
                5-Channel Composite <em>Tracking</em>
              </h2>
              <div className="landing-preview-disclaimer-row">
                <span className="landing-nonop-pill">NON-OPERATIONAL WORKSPACE PREVIEW</span>
                <span className="landing-nonop-note">Sign in to view real-time site telemetry</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleOpenAuth()}
              className="landing-authorize-link"
            >
              <span>Authorize workspace access</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="landing-channel-cards-grid">
            {channels.map((ch) => (
              <div
                key={ch.slot}
                className="landing-channel-card"
                onClick={() => handleOpenAuth()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenAuth();
                  }
                }}
              >
                <div className="landing-channel-card-top">
                  <span className="landing-channel-slot">{ch.slot}</span>
                  <span className="landing-channel-status-pill">
                    <span className="landing-channel-dot" aria-hidden="true" />
                    <span>{ch.status}</span>
                  </span>
                </div>
                <div className="landing-channel-name">{ch.name}</div>
                <div className="landing-channel-stats">
                  <span>{ch.voltage}</span>
                  <span>{ch.current}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Editorial Closing Call to Action ── */}
        <section className="landing-cta-section" aria-labelledby="cta-heading">
          <div className="landing-cta-card">
            <div className="landing-cta-eyebrow">MIN-SAKTHI · SECURE WORKSPACE</div>
            <h2 id="cta-heading" className="landing-cta-heading">
              Authorize Mission-Control <em>Access</em>
            </h2>
            <p className="landing-cta-desc">
              Sign in to access your site&apos;s real-time power telemetry cockpit, multi-channel diagnostics,
              automated alert evaluations, and historical event logs.
            </p>
            <div className="landing-cta-actions">
              <button
                type="button"
                onClick={() => handleOpenAuth()}
                className="landing-cta-button"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ── Clean Editorial Footer (Zero public role shortcuts) ── */}
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand">
            <span className="landing-footer-wordmark">MIN-SAKTHI V2</span>
            <span className="landing-footer-sep">—</span>
            <span>Energy Intelligence Platform by iSwiftPro Electronics</span>
          </div>

          <div className="landing-footer-meta">
            Sessions authenticated via secure HttpOnly tokens. All rights reserved.
          </div>
        </div>
      </footer>

      {/* ── Authentication Modal ── */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={handleCloseAuth}
        onSuccess={onSuccess}
        initialEmail={prefillEmail}
      />
    </div>
  );
};

export default LandingPage;
