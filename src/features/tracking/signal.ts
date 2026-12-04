import type { SignalQuality } from '@/lib/tracking/fixes';

export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`;
}

/** Text for the signal chip. Honest about stale data instead of showing an old dot as live. */
export function signalLabel(quality: SignalQuality, lastFixAt: number | null, now: number): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (lastFixAt === null) return { label: 'Waiting for driver location', tone: 'warn' };
  if (quality === 'live') return { label: 'Live', tone: 'good' };
  if (quality === 'weak') return { label: `Weak signal · ${ago(now - lastFixAt)}`, tone: 'warn' };
  return { label: `Signal lost · last seen ${ago(now - lastFixAt)}`, tone: 'bad' };
}
