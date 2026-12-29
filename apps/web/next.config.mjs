const nextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  output: process.env.NEXT_OUTPUT_STANDALONE === 'true' ? 'standalone' : undefined,
  transpilePackages: [
    '@crownprism/shared-types',
    '@crownprism/file-validation',
    '@crownprism/tool-registry',
    '@crownprism/design-system',
    '@crownprism/ui',
    '@crownprism/browser-processing',
    '@crownprism/workflow-engine'
  ],
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      https: false,
      http: false,
      stream: false,
      zlib: false
    };
    return config;
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' }
        ]
      }
    ];
  }
};

export default nextConfig;
