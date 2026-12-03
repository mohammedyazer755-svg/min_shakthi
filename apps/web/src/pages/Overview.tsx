import React, { useMemo, useState, useEffect } from 'react';
import {
  Activity,
  Cpu,
  ChevronDown,
  ChevronUp,
  Bell,
  Zap,
  ZapOff,
  ArrowUpRight,
  Radio,
  ArrowRight,
  Check,
  Clock3,
  Wallet,
  Calendar,
  TrendingUp,
  Leaf,
  Gauge,
} from 'lucide-react';
import type { useLiveTelemetry } from '../live/useLiveTelemetry';
import { FreshnessLabel, MeasurementChart } from '../components';
import { useOptionalAuth } from '../auth/AuthContext';
import { API_BASE } from '../api';
import heroArchitectureImg from '../assets/dashboard/hero-architecture.jpg';
import deviceNodeImg from '../assets/dashboard/device-node.jpg';
import insightsOliveSilkImg from '../assets/dashboard/insights-olive-silk.jpg';
import type { IncidentRecord } from '@minsakthi/contracts';
import './overview.css';

export interface OverviewProps {
  telemetry: ReturnType<typeof useLiveTelemetry>;
  selectedDevice: string;
  onNavigate?: (route: string) => void;
}

export const Overview: React.FC<OverviewProps> = ({
  telemetry,
  selectedDevice,
  onNavigate,
}) => {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const accessToken = auth?.accessToken;
  const [recentIncident, setRecentIncident] = useState<IncidentRecord | null>(null);
  const [activeAlertCount, setActiveAlertCount] = useState<number | null>(null);

  useEffect(() => {
    if (!user?.siteId || !accessToken) return;
    let mounted = true;
    setRecentIncident(null);
    setActiveAlertCount(null);
    void fetch(
      `${API_BASE}/api/v1/sites/${user.siteId}/alerts?deviceId=${encodeURIComponent(selectedDevice)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (mounted) {
          setActiveAlertCount(
            (data.alerts ?? []).filter((alert: { state: string }) => alert.state === 'open').length
          );
        }
      })
      .catch(() => {});

    async function loadRecentIncident() {
      try {
        const res = await fetch(
          `${API_BASE}/api/v1/sites/${user!.siteId}/incidents?deviceId=${encodeURIComponent(selectedDevice)}&limit=1`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (res.ok) {
          const data = (await res.json()) as { incidents?: IncidentRecord[] };
          if (mounted && data.incidents && data.incidents[0]) {
            setRecentIncident(data.incidents[0]);
          } else if (mounted) {
            setRecentIncident(null);
          }
        }
      } catch {
        if (mounted) setRecentIncident(null);
      }
    }
    loadRecentIncident();
    return () => {
      mounted = false;
    };
  }, [user?.siteId, accessToken, selectedDevice]);

  const { channels, coverage, powerHistory, streamStatus, lastDisplayLatencyMs } = telemetry;

  const [measurementsExpanded, setMeasurementsExpanded] = useState<boolean>(true);
  const [trendMetric, setTrendMetric] = useState<'power' | 'current' | 'voltage'>('power');

  const dotColor =
    streamStatus.tone === 'positive'
      ? '#6D7A38'
      : streamStatus.tone === 'critical'
        ? '#A52E38'
        : streamStatus.tone === 'warning'
          ? '#B27222'
          : '#8D6E73';

  // Illustrative rate for cost estimates, not a verified electricity tariff.
  const TARIFF_INR_PER_KWH = 7.5;

  const { totalPower, activeCount, configuredCount, peakChannel } = useMemo(() => {
    let sum = 0;
    let active = 0;
    let configured = 0;
    let top: { label: string; slot: number; power: number } | null = null;

    for (const ch of channels) {
      if (ch.freshness !== 'unconfigured') {
        configured += 1;
        if (ch.lastSample && ch.freshness === 'fresh') {
          const p = Math.max(0, ch.lastSample.values.power);
          sum += ch.lastSample.values.power;
          active += 1;
          if (!top || p > top.power) {
            top = { label: ch.label, slot: ch.displaySlot ?? active, power: p };
          }
        }
      }
    }

    return {
      totalPower: sum,
      activeCount: active,
      configuredCount: configured,
      peakChannel: top,
    };
  }, [channels]);

  const liveCostPerHour = (totalPower / 1000) * TARIFF_INR_PER_KWH;
  const dailyProjectedKwh = (totalPower * 24) / 1000;
  const dailyProjectedCostInr = liveCostPerHour * 24;

  const honestStatusMessage = useMemo(() => {
    if (configuredCount > 0 && activeCount > 0 && activeCount < configuredCount) {
      return 'Some channels unavailable';
    }
    if (streamStatus.tone !== 'positive') return streamStatus.label;
    if (configuredCount === 0) return 'Waiting for channel setup';
    if (activeCount === 0) return 'Waiting for readings';
    return 'Receiving readings';
  }, [streamStatus.tone, streamStatus.label, configuredCount, activeCount]);

  const { voltageRange, freqRange, totalCurrent, latestReceiptLabel } = useMemo(() => {
    let minV = Number.POSITIVE_INFINITY;
    let maxV = Number.NEGATIVE_INFINITY;
    let minF = Number.POSITIVE_INFINITY;
    let maxF = Number.NEGATIVE_INFINITY;
    let sumI = 0;
    let count = 0;
    let latestMs = 0;

    for (const ch of channels) {
      if (ch.lastSample && ch.freshness === 'fresh') {
        const v = ch.lastSample.values.voltage;
        const f = ch.lastSample.values.frequency;
        const i = ch.lastSample.values.current;
        const ts = Date.parse(ch.lastSample.receivedAt);

        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
        if (f < minF) minF = f;
        if (f > maxF) maxF = f;
        if (Number.isFinite(ts) && ts > latestMs) latestMs = ts;
        sumI += i;
        count += 1;
      }
    }

    if (count === 0) {
      return { voltageRange: '—', freqRange: '—', totalCurrent: '—', latestReceiptLabel: '—' };
    }

    const vStr = minV === maxV ? `${minV.toFixed(1)} V` : `${minV.toFixed(1)} – ${maxV.toFixed(1)} V`;
    const fStr = minF === maxF ? `${minF.toFixed(2)} Hz` : `${minF.toFixed(2)} – ${maxF.toFixed(2)} Hz`;
    const receiptStr = latestMs
      ? new Date(latestMs).toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : '—';

    return {
      voltageRange: vStr,
      freqRange: fStr,
      totalCurrent: `${sumI.toFixed(2)} A`,
      latestReceiptLabel: receiptStr,
    };
  }, [channels]);

  const chartSeries = useMemo(() => {
    const seriesColors = ['#762B40', '#89934D', '#A45A62', '#6C515B', '#B87B75'];
    const currentHist =
      (
        telemetry as {
          currentHistory?: Record<string, Array<{ timestamp: string; value: number | null }>>;
        }
      ).currentHistory || {};
    const voltageHist =
      (
        telemetry as {
          voltageHistory?: Record<string, Array<{ timestamp: string; value: number | null }>>;
        }
      ).voltageHistory || {};
    const historySource =
      trendMetric === 'current'
        ? currentHist
        : trendMetric === 'voltage'
          ? voltageHist
          : powerHistory;
    const unit = trendMetric === 'current' ? 'A' : trendMetric === 'voltage' ? 'V' : 'W';

    return channels
      .filter((ch) => ch.freshness !== 'unconfigured')
      .map((ch, idx) => ({
        id: ch.rawChannelId,
        name: ch.label,
        color: seriesColors[idx % seriesColors.length] ?? '#762B40',
        unit,
        data: historySource[ch.rawChannelId] || [],
      }));
  }, [channels, powerHistory, telemetry, trendMetric]);

  // Real sparkline points derived from latest active channel power history
  const sparkline = useMemo(() => {
    const allPts: number[] = [];
    for (const ch of channels) {
      if (ch.freshness === 'fresh' && powerHistory[ch.rawChannelId]) {
        const vals = powerHistory[ch.rawChannelId]!
          .map((p) => p.value)
          .filter((v): v is number => v !== null && Number.isFinite(v));
        if (vals.length > 1) {
          allPts.push(...vals.slice(-16));
          break;
        }
      }
    }
    if (allPts.length < 2) return null;
    const min = Math.min(...allPts);
    const max = Math.max(...allPts);
    const span = Math.max(0.1, max - min);
    const coords = allPts.map((v, i) => ({
      x: (i / (allPts.length - 1)) * 78 + 2,
      y: 27 - ((v - min) / span) * 20,
    }));
    let line = `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1]!;
      const curr = coords[i]!;
      const cx = ((prev.x + curr.x) * 0.5).toFixed(1);
      line += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
    const last = coords[coords.length - 1]!;
    const area = `${line} L ${last.x.toFixed(1)} 33 L ${coords[0]!.x.toFixed(1)} 33 Z`;
    return { line, area };
  }, [channels, powerHistory]);

  const reporting = coverage?.reportingSlots ?? activeCount;
  const configured = coverage?.configuredSlots ?? configuredCount;
  const coveragePct = configured > 0 ? Math.round((reporting / configured) * 100) : 0;
  const gaugeRadius = 36;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - coveragePct / 100);

  const hasTrend = chartSeries.some((series) => series.data.some((point) => point.value !== null));
  const hasSnapshot = telemetry.snapshot !== null || channels.length > 0;
  const canManage = user?.role === 'admin';
  const channelSlots = Array.from({ length: 5 }, (_, index) => ({
    slot: index + 1,
    channel: channels.find((channel) => channel.displaySlot === index + 1),
  }));

  const socketConnected = telemetry.connectionState === 'connected';

  return (
    <div className="overview-dashboard">
      {/* ── 1. Editorial Hero Stage with Blended Architectural Photography ── */}
      <header className="overview-hero-stage">
        <div className="overview-hero-arch-backdrop" aria-hidden="true">
          <img
            src={heroArchitectureImg}
            alt=""
            className="overview-hero-arch-img"
          />
          <div className="overview-hero-arch-wash" />
        </div>

        <div className="overview-hero-content">
          <p className="overview-eyebrow">
            <span className="overview-eyebrow-diamond" />
            <span>ENERGY WORKSPACE</span>
            <span className="overview-heading-divider">/</span>
            <span>OVERVIEW</span>
          </p>
          <h1>
            Your Energy,
            <span className="overview-hero-title-accent">In Focus.</span>
          </h1>
          <p className="overview-description">
            Real-time monitoring and intelligent insights for better energy management.
          </p>

          <div className="overview-hero-meta">
            <div className="overview-device-state" role="status">
              <span className="overview-status-dot" style={{ background: dotColor }} />
              <div>
                <strong>{honestStatusMessage}</strong>
                <span>{selectedDevice}</span>
              </div>
            </div>

            <button
              type="button"
              className="overview-history-action"
              onClick={() => onNavigate?.('/insights/history')}
            >
              <Clock3 size={14} aria-hidden="true" />
              <span>View history</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Conditional Recent Incident Context Banner */}
      {recentIncident && (
        <div
          className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            background: '#FFF8F2',
            borderColor: '#D49C98',
            color: '#291B20',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <ZapOff className="w-5 h-5 flex-shrink-0" style={{ color: '#762B40' }} aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-bold truncate">{recentIncident.title}</div>
              <div className="mt-0.5 line-clamp-1" style={{ color: '#684F55' }}>
                {recentIncident.summary}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.(`/insights/incidents?incidentId=${recentIncident.id}`)}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg font-bold text-[#FFF8F2] transition-opacity hover:opacity-90"
            style={{ background: '#762B40' }}
          >
            Investigate Event →
          </button>
        </div>
      )}

      {/* ── 2. Layered KPI Row + Olive Circular Coverage Gauge ── */}
      <section className="overview-kpi-band" aria-label="Energy summary">
        {/* Card 1: Rich Burgundy Live Power Card */}
        <article className="overview-card overview-power-panel">
          <div className="overview-card-top">
            <span>Power now</span>
            <span className="overview-icon-tile">
              <Zap size={16} aria-hidden="true" />
            </span>
          </div>

          <div className="overview-power-body">
            <div className="overview-power-value">
              <span>{activeCount > 0 ? totalPower.toFixed(1) : '—'}</span>
              <small>W</small>
            </div>

            {sparkline && (
              <svg className="overview-power-sparkline" viewBox="0 0 82 34" aria-hidden="true">
                <defs>
                  <linearGradient id="ovPowerSparkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F2DCD0" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#F2DCD0" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={sparkline.area} fill="url(#ovPowerSparkGrad)" />
                <path
                  d={sparkline.line}
                  fill="none"
                  stroke="#F7E4DA"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>

          <div className="overview-power-footer">
            <span>
              {activeCount > 0
                ? `Across ${activeCount} reporting ${activeCount === 1 ? 'channel' : 'channels'}`
                : 'Waiting for fresh measurements'}
            </span>
            <span className="overview-power-tag">
              {activeCount > 0 ? 'Live measurement' : 'Awaiting device'}
            </span>
          </div>
        </article>

        {/* Card 2: Estimated Cost Rate */}
        <article className="overview-card overview-ivory-kpi">
          <div className="overview-card-top">
            <span>Estimated cost rate</span>
            <span className="overview-currency-badge">₹ INR</span>
          </div>
          <div className="overview-stat-value">
            <span>₹</span>
            {activeCount > 0 ? liveCostPerHour.toFixed(2) : '—'}
            <small>/hr</small>
          </div>
          <div className="overview-card-bottom">
            <span>
              {activeCount > 0
                ? 'Illustrative ₹7.50/kWh'
                : 'Waiting for power'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate?.('/energy')}
              aria-label="View detailed energy usage and history"
            >
              <span>Usage details</span>
              <ArrowRight size={11} aria-hidden="true" />
            </button>
          </div>
        </article>

        {/* Card 3: Channels Reporting */}
        <article className="overview-card overview-ivory-kpi">
          <div className="overview-card-top">
            <span>Channels reporting</span>
            <span className="overview-card-icon">
              <Cpu size={15} aria-hidden="true" />
            </span>
          </div>
          <div className="overview-stat-value">
            {hasSnapshot ? reporting : '—'}
            {hasSnapshot && <span>/{configured}</span>}
          </div>
          <div className="overview-slot-indicators" aria-hidden="true">
            {channelSlots.map(({ slot, channel }) => (
              <span key={slot} data-reporting={channel?.freshness === 'fresh'} />
            ))}
          </div>
          <div className="overview-card-bottom">
            <span>
              {!hasSnapshot
                ? 'Checking channel configuration'
                : configured === 0
                  ? 'No configured channels'
                  : `${reporting}/${configured} reporting · ${reporting < configured ? 'Partial coverage' : 'Full reporting'}`}
            </span>
            <button type="button" onClick={() => onNavigate?.('/channels')} aria-label="View channels">
              <ArrowUpRight size={14} />
            </button>
          </div>
        </article>

        {/* Card 4: Alerts Needing Attention */}
        <article className="overview-card overview-ivory-kpi">
          <div className="overview-card-top">
            <span>Alerts needing attention</span>
            <span className="overview-card-icon">
              <Bell size={15} aria-hidden="true" />
            </span>
          </div>
          <div className="overview-stat-value">
            {activeAlertCount ?? '—'}
            <small>open</small>
          </div>
          <div className="overview-card-bottom">
            <span>
              {activeAlertCount === null
                ? 'Checking recorded alerts'
                : activeAlertCount === 0
                  ? 'No open alerts recorded'
                  : 'Open alerts require review'}
            </span>
            <button type="button" onClick={() => onNavigate?.('/alerts')} aria-label="View alerts">
              <ArrowUpRight size={14} />
            </button>
          </div>
        </article>

        {/* Card 5: Olive Circular Coverage & Load Summary Card */}
        <article className="overview-card overview-coverage-card" aria-label="Channel reporting coverage">
          <div className="overview-gauge-wrap">
            <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
              <circle
                cx="44"
                cy="44"
                r={gaugeRadius}
                fill="none"
                stroke="#E7D9CE"
                strokeWidth="9"
              />
              <circle
                cx="44"
                cy="44"
                r={gaugeRadius}
                fill="none"
                stroke="#89934D"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={gaugeCircumference}
                strokeDashoffset={hasSnapshot ? gaugeDashOffset : gaugeCircumference}
                transform="rotate(-90 44 44)"
              />
            </svg>
            <div className="overview-gauge-center">
              <Leaf size={11} style={{ color: '#89934D', marginBottom: 1 }} aria-hidden="true" />
              <strong>{hasSnapshot && configured > 0 ? `${coveragePct}%` : '—'}</strong>
              <span>Coverage</span>
            </div>
          </div>

          <div className="overview-gauge-stats">
            <div className="overview-gauge-row">
              <Zap size={13} style={{ color: '#762B40', flexShrink: 0 }} aria-hidden="true" />
              <div>
                <strong>{activeCount > 0 ? `${totalPower.toFixed(1)} W` : '—'}</strong>
                <span>Current Load</span>
              </div>
            </div>
            <div className="overview-gauge-row">
              <Gauge size={13} style={{ color: '#89934D', flexShrink: 0 }} aria-hidden="true" />
              <div>
                <strong>{totalCurrent}</strong>
                <span>Active Current</span>
              </div>
            </div>
            <div className="overview-gauge-row">
              <Activity size={13} style={{ color: '#54202E', flexShrink: 0 }} aria-hidden="true" />
              <div>
                <strong>{freqRange}</strong>
                <span>Line Frequency</span>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* ── 3. Main 3-Column Analytics Row (Chart | Channel-wise Load | Cost & Usage) ── */}
      <div className="overview-monitoring-grid">
        {/* Left: Energy Consumption / Active Power Trend */}
        <section className="overview-card overview-trend-panel">
          <div className="overview-panel-header">
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <TrendingUp size={15} aria-hidden="true" />
              </span>
              <div>
                <h2>
                  {trendMetric === 'current'
                    ? 'Active Current Trend'
                    : trendMetric === 'voltage'
                      ? 'Voltage Trend'
                      : 'Active Power Trend'}
                </h2>
              </div>
            </div>

            <div className="overview-chart-tabs" role="group" aria-label="Trend measurement">
              {[
                { id: 'power', label: 'Power (W)' },
                { id: 'current', label: 'Current (A)' },
                { id: 'voltage', label: 'Voltage (V)' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={trendMetric === item.id}
                  onClick={() => setTrendMetric(item.id as 'power' | 'current' | 'voltage')}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {hasTrend ? (
            <MeasurementChart
              title={
                trendMetric === 'current'
                  ? 'Channel current · A'
                  : trendMetric === 'voltage'
                    ? 'Channel voltage · V'
                    : 'Channel power · W'
              }
              series={chartSeries}
              height={240}
              framed={false}
              smooth={true}
              areaOpacity={0.32}
              timeWindowSeconds={120}
              gapThresholdMs={(telemetry.snapshot?.expectedIntervalMs ?? 5000) * 3}
              ariaDescription="Recorded electrical measurements with visible breaks during communication gaps"
            />
          ) : (
            <div className="overview-chart-empty">
              <div className="overview-empty-icon">
                <Radio size={22} strokeWidth={1.5} aria-hidden="true" />
              </div>
              <span className="overview-empty-kicker">YOUR MONITORING STARTS HERE</span>
              <h3>{activeCount > 0 ? 'Building your trend.' : 'A clear picture starts with a reading.'}</h3>
              <p>
                {activeCount > 0
                  ? 'Fresh measurements are arriving. This trend fills in as samples are collected.'
                  : hasSnapshot && configuredCount === 0
                    ? 'Configure your device channels to start monitoring voltage, current, and power.'
                    : 'Your chart will build automatically when fresh measurements arrive from your device.'}
              </p>
              <ol className="overview-readiness" aria-label="Monitoring readiness">
                {[
                  ['Device selected', Boolean(selectedDevice)],
                  ['Channels configured', configuredCount > 0],
                  ['Fresh readings', activeCount > 0],
                ].map(([label, ready], index) => (
                  <li key={String(label)} data-ready={Boolean(ready)}>
                    <span>{ready ? <Check size={11} aria-hidden="true" /> : String(index + 1).padStart(2, '0')}</span>
                    {label}
                  </li>
                ))}
              </ol>
              {onNavigate && (
                <button
                  type="button"
                  className="overview-empty-action"
                  onClick={() =>
                    onNavigate(canManage && hasSnapshot && configuredCount === 0 ? '/manage/devices' : '/channels')
                  }
                >
                  {canManage && hasSnapshot && configuredCount === 0 ? 'Configure channels' : 'View channel status'}
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <footer className="overview-trend-footer">
            <span className="overview-status-dot" style={{ background: dotColor }} />
            <span>{activeCount > 0 ? 'Fresh measurements · gaps remain visible' : honestStatusMessage}</span>
            <span className="overview-chart-window">Latest 2 minutes</span>
          </footer>
        </section>

        {/* Center: Channel-wise Load (All 5 Hardware Channels with Olive Progress Bars) */}
        <aside className="overview-card overview-channel-panel">
          <div className="overview-panel-header">
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <Cpu size={15} aria-hidden="true" />
              </span>
              <h2>Channel-wise Load</h2>
            </div>
            <button type="button" className="overview-link-btn" onClick={() => onNavigate?.('/channels')}>
              View All <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="overview-channel-list">
            {channelSlots.map(({ slot, channel: ch }) => {
              const isFresh = ch?.freshness === 'fresh' && ch.lastSample != null;
              const chPower = isFresh ? Math.max(0, ch!.lastSample!.values.power) : 0;
              const pct = isFresh && totalPower > 0 ? Math.min(100, Math.round((chPower / totalPower) * 100)) : 0;
              const stateText = !hasSnapshot
                ? 'Checking configuration'
                : !ch || ch.freshness === 'unconfigured'
                  ? 'Not configured'
                  : ch.freshness === 'fresh'
                    ? 'Reporting'
                    : 'No fresh readings';
              const displayName = ch?.label
                ? ch.label.replace(/\s*\(Unconfigured\)$/i, '')
                : `Channel ${String(slot).padStart(2, '0')}`;

              return (
                <div className="overview-channel-row" key={slot} data-reporting={isFresh}>
                  <span className="overview-channel-number">{String(slot).padStart(2, '0')}</span>
                  <div className="overview-channel-info">
                    <div className="overview-channel-label-line">
                      <strong title={ch?.label ?? displayName}>{displayName}</strong>
                      <span className="overview-channel-sub">{stateText}</span>
                    </div>
                    <div className="overview-channel-bar-track" aria-hidden="true">
                      <div className="overview-channel-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="overview-channel-reading">
                    {isFresh ? (
                      <>
                        {chPower.toFixed(1)} W<small>({pct}%)</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right: Cost & Usage */}
        <aside className="overview-card">
          <div className="overview-panel-header">
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <Wallet size={15} aria-hidden="true" />
              </span>
              <h2>Cost &amp; Usage</h2>
            </div>
          </div>

          <div className="overview-cost-subcards">
            <div className="overview-cost-subcard">
              <div className="overview-cost-subcard-label">
                <Clock3 size={13} style={{ color: '#762B40' }} aria-hidden="true" />
                <span>Hourly Rate</span>
              </div>
              <strong>{activeCount > 0 ? `₹${liveCostPerHour.toFixed(2)}` : '—'}</strong>
              <span>{activeCount > 0 ? 'per hour at ₹7.50/kWh' : 'Awaiting load'}</span>
            </div>

            <div className="overview-cost-subcard">
              <div className="overview-cost-subcard-label">
                <Calendar size={13} style={{ color: '#762B40' }} aria-hidden="true" />
                <span>24h Pace (Est.)</span>
              </div>
              <strong>{activeCount > 0 ? `${dailyProjectedKwh.toFixed(1)} kWh` : '—'}</strong>
              <span>{activeCount > 0 ? `≈ ₹${dailyProjectedCostInr.toFixed(0)} / day` : 'Insufficient data'}</span>
            </div>
          </div>

          <div className="overview-cost-basis">
            <span>Tariff Basis</span>
            <strong>₹7.50 / kWh</strong>
          </div>

          <div className="overview-cost-note">
            <span>Tariff estimates are illustrative only.</span>
            <button type="button" className="overview-link-btn" onClick={() => onNavigate?.('/energy')}>
              Open Billing <ArrowRight size={12} aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>

      {/* ── 4. Lower 3-Column Row (Device Status | Electrical Snapshot | Energy Insights) ── */}
      <div className="overview-bottom-grid">
        {/* Left: Device Status */}
        <section className="overview-card">
          <div className="overview-panel-header">
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <Cpu size={15} aria-hidden="true" />
              </span>
              <h2>Device Status</h2>
            </div>
            <span className="overview-status-badge">
              <span className="overview-status-dot" style={{ background: dotColor }} />
              <span>{streamStatus.label}</span>
            </span>
          </div>

          <div className="overview-device-grid">
            <img
              src={deviceNodeImg}
              alt="Industrial IoT edge energy monitoring unit"
              className="overview-device-thumb"
            />
            <div className="overview-device-rows">
              <div className="overview-device-kv">
                <span>Device ID</span>
                <strong className="font-mono">{selectedDevice}</strong>
              </div>
              <div className="overview-device-kv">
                <span>MQTT Connection</span>
                <strong>{socketConnected ? 'Connected' : 'Disconnected'}</strong>
              </div>
              <div className="overview-device-kv">
                <span>Latest Receipt</span>
                <strong>{latestReceiptLabel}</strong>
              </div>
              <div className="overview-device-kv">
                <span>Display ACK:</span>
                <strong>{lastDisplayLatencyMs !== null ? `${lastDisplayLatencyMs}ms` : '—'}</strong>
              </div>
            </div>
          </div>
        </section>

        {/* Middle: Electrical Snapshot */}
        <section className="overview-card">
          <div className="overview-panel-header">
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <Activity size={15} aria-hidden="true" />
              </span>
              <h2>Electrical snapshot</h2>
            </div>
            <button
              type="button"
              className="overview-link-btn"
              onClick={() => setMeasurementsExpanded((v) => !v)}
              aria-expanded={measurementsExpanded}
              aria-controls="overview-measurements-detail"
            >
              {measurementsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>

          {measurementsExpanded && (
            <div id="overview-measurements-detail" className="overview-highlights-grid">
              <div className="overview-highlight-tile">
                <span>Supply voltage</span>
                <strong>{voltageRange}</strong>
                <small>Reporting channels</small>
              </div>
              <div className="overview-highlight-tile">
                <span>Active current</span>
                <strong>{totalCurrent}</strong>
                <small>Combined load</small>
              </div>
              <div className="overview-highlight-tile">
                <span>Grid frequency</span>
                <strong>{freqRange}</strong>
                <small>Line frequency</small>
              </div>
            </div>
          )}
        </section>

        {/* Right: Energy Insights with Flowing Olive Silk Asset */}
        <section className="overview-card overview-insights-card">
          <div className="overview-insights-silk-bg" aria-hidden="true">
            <img src={insightsOliveSilkImg} alt="" className="overview-insights-silk-img" />
          </div>

          <div className="overview-panel-header" style={{ position: 'relative', zIndex: 1 }}>
            <div className="overview-panel-title-group">
              <span className="overview-card-icon">
                <Leaf size={15} aria-hidden="true" />
              </span>
              <h2>Energy Insights</h2>
            </div>
          </div>

          <div className="overview-insights-body">
            <span className="overview-insights-leaf" aria-hidden="true">
              <Leaf size={14} />
            </span>
            <p>
              {activeCount > 0 && peakChannel && totalPower > 0
                ? `${peakChannel.label} (CH0${peakChannel.slot}) currently draws ${Math.round((peakChannel.power / totalPower) * 100)}% of total measured load (${peakChannel.power.toFixed(1)} W).`
                : activeCount < configured
                  ? `${reporting} of ${configured} configured channels are reporting fresh telemetry.`
                  : 'Connect an active node to analyze live channel load balance and grid stability.'}
            </p>
          </div>

          <div style={{ position: 'relative', zIndex: 1, marginTop: 'auto' }}>
            <button type="button" className="overview-link-btn" onClick={() => onNavigate?.('/insights/trends')}>
              View All Insights <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      {/* ── 5. Expandable Hardware Channel Mappings Table (CH01–CH05) ── */}
      <details className="overview-channel-details">
        <summary>
          <span>
            <Cpu size={15} aria-hidden="true" />
            Detailed channel readings
          </span>
          <span>
            CH01–CH05 <ChevronDown size={15} aria-hidden="true" />
          </span>
        </summary>
        <div className="overview-details-content">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <h3 style={{ fontSize: 13, fontWeight: 600, color: '#291B20', margin: 0 }}>
                Hardware Channel Mappings (CH01–CH05)
              </h3>
              <p style={{ fontSize: 12, color: '#684F55', marginTop: 2 }}>
                Live electrical readings for each mapped channel.
              </p>
            </div>
            <span style={{ fontSize: 12, color: '#684F55', fontWeight: 500 }}>
              Slots reporting: {activeCount}/{configuredCount}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #D49C98', background: '#F6E6DA' }}>
                  {[
                    'Slot',
                    'Channel / Label',
                    'Voltage',
                    'Current',
                    'Power',
                    'Energy (Raw)',
                    'Freq',
                    'Est. rate (₹/hr)',
                    'Status',
                  ].map((h, i) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 12px',
                        color: '#54202E',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        fontSize: 10,
                        letterSpacing: '0.1em',
                        textAlign: i >= 2 && i <= 7 ? 'right' : i === 8 ? 'center' : 'left',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {channels.length === 0 && (
                  <tr>
                    <td colSpan={9} className="overview-table-empty">
                      Channel measurements will appear after your device configuration is received.
                    </td>
                  </tr>
                )}
                {channels.map((ch, idx) => {
                  const s = ch.freshness === 'fresh' ? ch.lastSample : null;
                  const isUnconf = ch.freshness === 'unconfigured';
                  return (
                    <tr
                      key={ch.displaySlot ?? idx}
                      style={{
                        borderBottom: '1px solid #EAD6CA',
                        opacity: isUnconf ? 0.5 : 1,
                        color: '#291B20',
                      }}
                    >
                      <td style={{ padding: '12px', fontWeight: 700, color: '#762B40', fontFamily: 'monospace' }}>
                        {`CH0${ch.displaySlot ?? idx + 1}`}
                      </td>
                      <td style={{ padding: '12px', fontWeight: 500, color: '#291B20' }}>
                        {ch.label}
                        <span style={{ display: 'block', fontSize: 11, color: '#684F55', fontFamily: 'monospace' }}>
                          {ch.rawChannelId}
                        </span>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums' }}>
                        {s?.values.voltage != null ? `${s.values.voltage.toFixed(2)} V` : '—'}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums' }}>
                        {s?.values.current != null ? `${s.values.current.toFixed(2)} A` : '—'}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {s?.values.power != null ? `${s.values.power.toFixed(2)} W` : '—'}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', color: '#684F55' }}>
                        {s?.values.energyRaw != null ? s.values.energyRaw : '—'}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums' }}>
                        {s?.values.frequency != null ? `${s.values.frequency.toFixed(2)} Hz` : '—'}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums' }}>
                        {s?.values.power != null ? (
                          <div>
                            <span style={{ fontWeight: 600, color: '#762B40' }}>
                              {`₹${((s.values.power / 1000) * TARIFF_INR_PER_KWH).toFixed(2)}/hr`}
                            </span>
                            <span style={{ display: 'block', fontSize: 10, color: '#684F55' }}>
                              At ₹7.50/kWh
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        <FreshnessLabel freshness={ch.freshness} lastReceivedAt={ch.lastReceivedAt} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </div>
  );
};

export default Overview;
