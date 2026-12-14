const path = require('path');

module.exports = {
  externals: {
    '@google-cloud/kms': 'commonjs @google-cloud/kms',
    '@vercel/oidc': 'commonjs @vercel/oidc',
    '@fastify/static': 'commonjs @fastify/static',
    '@nestjs/swagger': 'commonjs @nestjs/swagger',
    'pdf-parse': 'commonjs pdf-parse',
    'pdf-parse/worker': 'commonjs pdf-parse/worker'
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    },
    extensions: ['.ts', '.tsx', '.js', '.jsx']
  }
};
