'use client';

import { useStart } from '@/components/use-start';
import { startMessages } from '@/lib/messages';

export default function Boot() {
  useStart(startMessages);
  return null;
}
