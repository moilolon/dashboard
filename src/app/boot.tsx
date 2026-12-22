'use client';

import { useStart } from '@/components/use-start';
import { startSummary } from '@/lib/summary';

export default function Boot() {
  useStart(startSummary);
  return null;
}
