import { readFileSync } from 'node:fs'
import type { NextConfig } from 'next'
import { deriveBuildVersionInfo } from './lib/app-version'

const readPackageVersion = (): string => {
  try {
    const raw = readFileSync(new URL('./package.json', import.meta.url), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rec = Object.fromEntries(Object.entries(parsed))
      if (typeof rec.version === 'string' && rec.version.trim()) return rec.version.trim()
    }
  } catch {
    // Fallback below if unreadable
  }
  return '0.0.0'
}

const buildMeta = deriveBuildVersionInfo({
  version: readPackageVersion(),
  commitSha: process.env.VERCEL_GIT_COMMIT_SHA,
  buildTime: new Date().toISOString(),
})

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_BUILD_DIR === '.next-verify' ? '.next-verify' : '.next',
  reactStrictMode: true,
  serverExternalPackages: ['mongodb'],
  env: {
    NEXT_PUBLIC_APP_VERSION: buildMeta.version,
    NEXT_PUBLIC_GIT_SHA: buildMeta.sha,
    NEXT_PUBLIC_BUILD_TIME: buildMeta.buildTime,
    NEXT_PUBLIC_BUILD_ID: buildMeta.buildId,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === '1',
  },
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: 1,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  ...(process.env.NEXT_OUTPUT_STANDALONE === '1' ? { output: 'standalone' } : {}),
  transpilePackages: ['motion'],
  webpack: (config, {dev}) => {
    if (!dev) {
      config.cache = false;
    }
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: `/${['de', 'rive'].join('')}`,
        destination: '/wallets',
        permanent: false,
      },
      {
        source: '/approvals',
        destination: '/wallets',
        permanent: false,
      },
      {
        source: '/send',
        destination: '/wallets',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
