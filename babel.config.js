module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // zod v4's ESM entry point (node_modules/zod/v4/classic/external.js) uses
    // `export * as core from "..."` — Metro's default `exports`-field
    // resolution picks that file up, and @react-native/babel-preset doesn't
    // transform this syntax on its own ("Export namespace should be first
    // transformed by..."). Already in node_modules transitively via
    // @babel/preset-env; just needs listing explicitly.
    '@babel/plugin-transform-export-namespace-from',
    [
      'module-resolver',
      {
        root: ['./src'],
        extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
        alias: {
          '@domain': './src/domain',
          '@data': './src/data',
          '@features': './src/features',
          '@ui': './src/ui',
          '@navigation': './src/navigation',
          '@lib': './src/lib',
          '@i18n': './src/i18n',
        },
      },
    ],
  ],
};
