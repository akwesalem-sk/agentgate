/** @type {import('next').NextConfig} */
module.exports = {
  webpack: (config) => {
    // Silences optional-dependency warnings from WalletConnect.
    config.externals.push("pino-pretty", "lokijs", "encoding");
    return config;
  },
};
