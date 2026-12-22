'use client';

import { useStart } from '@/components/use-start';
import { startGroceries } from '@/lib/groceries';

export default function Boot() {
  useStart(startGroceries);
  return null;
}
