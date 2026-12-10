import type { VisaStatus } from './enums';

export interface ReadinessInput {
  visaStatus: VisaStatus;
  members: number;
  passportsUploaded: number;
  hasInsurance: boolean;
  forexPlanned: boolean;
  packingDone: boolean;
  offlinePackDownloaded: boolean;
}

export type ReadinessKey = 'visa' | 'passports' | 'insurance' | 'forex' | 'packing' | 'offline';
export interface ReadinessItem {
  key: ReadinessKey;
  done: boolean;
  /** 0..1 partial progress (passports). */
  progress: number;
  detail?: string;
}

/** Pre-trip readiness checklist (BUILD_SPEC §8.2 Trip Home pre-trip). Percent = average progress. */
export function computeReadiness(i: ReadinessInput): { items: ReadinessItem[]; percent: number } {
  const visaDone = i.visaStatus === 'approved' || i.visaStatus === 'not_required';
  const pp = i.members ? Math.min(1, i.passportsUploaded / i.members) : 1;
  const items: ReadinessItem[] = [
    {
      key: 'visa',
      done: visaDone,
      progress: visaDone ? 1 : i.visaStatus === 'submitted' ? 0.5 : 0,
      detail: i.visaStatus,
    },
    { key: 'passports', done: pp >= 1, progress: pp, detail: `${i.passportsUploaded}/${i.members}` },
    { key: 'insurance', done: i.hasInsurance, progress: i.hasInsurance ? 1 : 0 },
    { key: 'forex', done: i.forexPlanned, progress: i.forexPlanned ? 1 : 0 },
    { key: 'packing', done: i.packingDone, progress: i.packingDone ? 1 : 0 },
    { key: 'offline', done: i.offlinePackDownloaded, progress: i.offlinePackDownloaded ? 1 : 0 },
  ];
  const percent = Math.round((items.reduce((a, x) => a + x.progress, 0) / items.length) * 100);
  return { items, percent };
}
