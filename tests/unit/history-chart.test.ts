import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SnapshotChannel, TelemetryPayload } from '@minsakthi/contracts';
import { HistoryChart } from '../../apps/web/src/components/HistoryChart';

const reading = (channelId: string, power: number, receivedAt = '2020-01-01T10:00:00.000Z'): TelemetryPayload => ({
  schemaVersion: 1,
  eventId: '11111111-1111-4111-8111-111111111111',
  serverEpoch: '22222222-2222-4222-8222-222222222222',
  sequence: '1',
  siteId: 'site_default',
  deviceId: 'prototype1',
  channelId,
  receivedAt,
  deviceTimestamp: null,
  values: { power, voltage: 230, current: 0, frequency: 50, energyRaw: '0' },
  energyUnit: 'unknown',
  quality: [],
  retained: false,
  persistence: 'committed',
});
const channels: SnapshotChannel[] = [{
  rawChannelId: 'channel1', displaySlot: 1, label: 'Archived main feed',
  freshness: 'offline_inferred', lastSample: null, lastReceivedAt: null,
}];
const render = (samples: TelemetryPayload[], loading = false, error: string | null = null) =>
  renderToStaticMarkup(React.createElement(HistoryChart, { samples, channels, page: 5, totalPages: 10, onPageChange: () => {}, loading, error }));

describe('Stored history charts', () => {
  it('graphs old persisted readings even when the channel is currently offline', () => {
    const html = render([reading('channel1', 100), reading('channel1', 120, '2020-01-01T10:00:05.000Z')]);
    expect(html).toContain('Archived main feed');
    expect(html).toContain('2020');
    expect(html).toContain('Active power history — page 5');
    expect(html).toContain('<svg');
    expect(html).toContain('2 stored readings');
  });

  it('keeps real zero values and falls back to raw labels for channels absent from live state', () => {
    const html = render([reading('channel9', 0)]);
    expect(html).toContain('channel9');
    expect(html).toContain('0.00 W');
    expect(html).toContain('<circle');
  });

  it('does not display old page data while replacement readings are loading', () => {
    const html = render([reading('channel1', 100)], true);
    expect(html).toContain('Loading recorded graph');
    expect(html).not.toContain('<svg');
  });

  it('distinguishes a failed query from an empty successful result', () => {
    expect(render([], false, 'Database unavailable')).toContain('historical graph is unavailable');
    const empty = render([]);
    expect(empty).toContain('No stored readings match this period and channel');
    expect(empty).not.toContain('<svg');
  });
});
