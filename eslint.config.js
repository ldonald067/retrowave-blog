import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

const unusedVars = [
  'error',
  { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
];

export default defineConfig([
  // Ignore all of ios/, not just the synced web copy. It holds Swift plus
  // whatever build output lands there — `npx cap sync` writes App/App/public and
  // an Xcode build writes DerivedData — and naming those paths one at a time
  // meant the next one silently turned `npm run lint` into a review of minified
  // vendor bundles.
  globalIgnores(['dist', 'ios']),
  {
    // Config files and the Deno edge functions sit outside the app's tsconfig,
    // so they get the rules that need no type information.
    files: ['**/*.{ts,tsx}'],
    ignores: ['src/**'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': unusedVars },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      // Type-aware, so a floating or misused promise is an error rather than
      // something the `void` convention has to catch by eye.
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': unusedVars,
      // React event props are typed `=> void` but an async handler there is
      // the norm; every one catches its own failures. Other misuse still fails.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    // `expect(supabase.from)` and `vi.fn(async () => value)` are how mocks are
    // written; these rules read them as bugs.
    files: ['src/**/__tests__/**', 'src/test/**'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/require-await': 'off',
      // Asymmetric matchers (`expect.stringContaining`) are typed `any`.
      '@typescript-eslint/no-unsafe-assignment': 'off',
    },
  },
]);
