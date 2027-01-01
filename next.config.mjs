/** @type {import('next').NextConfig} */
const staticExport = process.env.NEXT_STATIC_EXPORT === 'true';

const nextConfig = {
  poweredByHeader: false,
  ...(staticExport
    ? {
        output: 'export',
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;