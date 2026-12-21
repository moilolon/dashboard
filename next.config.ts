import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // /groceries/ with its slash, as the folders were served before
  trailingSlash: true,
};

export default nextConfig;
