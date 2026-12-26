const path = require('path');

module.exports = (options) => {
  const defaultExternals = Array.isArray(options.externals) ? options.externals : options.externals ? [options.externals] : [];

  return {
    ...options,
    externals: [
      ...defaultExternals,
      {
        '@google-cloud/kms': 'commonjs @google-cloud/kms',
        '@vercel/oidc': 'commonjs @vercel/oidc',
        '@fastify/static': 'commonjs @fastify/static',
        '@nestjs/swagger': 'commonjs @nestjs/swagger',
        'google-auth-library': 'commonjs google-auth-library',
        'pdf-parse': 'commonjs pdf-parse',
        'pdf-parse/worker': 'commonjs pdf-parse/worker'
      }
    ],
    resolve: {
      ...options.resolve,
      alias: {
        ...options.resolve?.alias,
        '@': path.resolve(__dirname, 'src')
      },
      extensions: ['.ts', '.tsx', '.js', '.jsx']
    }
  };
};
