'use client';

import { useCallback } from 'react';
import { useStart } from '@/components/use-start';
import type { Texts } from '@/lib/format';
import { startMessages } from '@/lib/messages';

export default function Boot({ texts }: { texts: Texts }) {
  useStart(useCallback((leaving: AbortSignal) => startMessages(texts, leaving), [texts]));
  return null;
}
