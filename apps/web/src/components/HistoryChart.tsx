import React, { useMemo, useState } from 'react';
import type { SnapshotChannel, TelemetryPayload } from '@minsakthi/contracts';
import { MeasurementChart, type ChartSeries } from './MeasurementChart';
import { Button } from './Button';

const measurements = {
  power: { label: 'Active power', unit: 'W' },
  voltage: { label: 'Voltage', unit: 'V' },
  current: { label: 'Current', unit: 'A' },
  frequency: { label: 'Frequency', unit: 'Hz' },
};
type Measurement = keyof typeof measurements;

interface HistoryChartProps {
  samples: TelemetryPayload[];
  channels: SnapshotChannel[];
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  error: string | null;
}

export const HistoryChart: React.FC<HistoryChartProps> = ({ samples, channels, page, totalPages, onPageChange, loading, error }) => {
  const [measurement, setMeasurement] = useState<Measurement>('power');
  const metric = measurements[measurement];
  const series = useMemo(() => {
    const colors = ['#762B40', '#89934D', '#A45A62', '#6C515B', '#B87B75'];
    const ids = [...new Set(samples.map(sample => sample.channelId))].sort();
    return ids.map((id, index): ChartSeries => ({
      id,
      name: channels.find(channel => channel.rawChannelId === id)?.label || id,
      color: colors[index % colors.length]!,
      unit: metric.unit,
      data: samples.filter(sample => sample.channelId === id).map(sample => ({
        timestamp: sample.receivedAt,
        value: sample.values[measurement],
      })),
    }));
  }, [samples, channels, measurement, metric.unit]);
  const times = samples.map(sample => Date.parse(sample.receivedAt)).filter(Number.isFinite);
  const formatDate = (time: number) => new Date(time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  return (
    <section
      aria-labelledby="history-graph-heading"
      aria-busy={loading}
      style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, boxShadow: 'var(--shadow-card)', minWidth: 0 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <div>
          <h3 id="history-graph-heading" style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
            Historical graph
          </h3>
          <p style={{ marginTop: 4, fontSize: 12, color: 'var(--text-secondary)' }}>
            {`Readings on page ${page} of ${totalPages}. View older records here or jump to a page below.`}
          </p>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-primary)' }}>
          Measurement
          <select
            aria-label="Graph measurement"
            value={measurement}
            onChange={event => setMeasurement(event.target.value as Measurement)}
            style={{ padding: '6px 10px', background: 'var(--canvas)', border: '1px solid var(--border-strong)', borderRadius: 6, color: 'var(--text-primary)' }}
          >
            {Object.entries(measurements).map(([key, value]) => <option key={key} value={key}>{value.label} ({value.unit})</option>)}
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <Button type="button" variant="secondary" size="sm" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>Newer records</Button>
        <Button type="button" variant="secondary" size="sm" disabled={loading || page >= totalPages} onClick={() => onPageChange(page + 1)}>Older records</Button>
      </div>
      {loading || error || samples.length === 0 ? (
        <p role="status" style={{ padding: '40px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
          {loading ? 'Loading recorded graph...' : error ? 'The historical graph is unavailable. Retry the query.' : 'No stored readings match this period and channel.'}
        </p>
      ) : (
        <>
          {times.length > 0 && (
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
              {`${formatDate(Math.min(...times))} – ${formatDate(Math.max(...times))} IST · ${samples.length} stored readings`}
            </p>
          )}
          <MeasurementChart
            key={measurement}
            title={`${metric.label} history — page ${page}`}
            series={series}
            height={280}
            framed={false}
            ariaDescription={`${metric.label} from the stored readings on this history page, ordered by receipt time. Missing intervals remain gaps.`}
          />
        </>
      )}
    </section>
  );
};
