import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'src/**/*',
      'backend/**/*',
      'worker/**/*',
      'server.ts',
      'vite.config.ts',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
