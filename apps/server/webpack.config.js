const path = require('path');

module.exports = {
  externals: { '@google-cloud/kms': 'commonjs @google-cloud/kms' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    },
    extensions: ['.ts', '.tsx', '.js', '.jsx']
  }
};
