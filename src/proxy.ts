import type { NextRequest } from 'next/server';
import { updateSession } from '@moilolon/auth';

// Renews the session before the private route runs, and tells it which address was asked for,
// for the ?next= of the sign-in. The public pages and prices.json stay out of the matcher: they
// come from the build, with no function. It lives in src/ beside app/: Next ignores it at the root.
export const proxy = (request: NextRequest) => updateSession(request);

// Next.js reads the matcher without running the file, so it is written out.
// src/lib/messages.test.ts checks it against the package's authMatcher.
export const config = { matcher: ['/messages/:path*'] };
