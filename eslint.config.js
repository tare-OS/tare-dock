import js from '@eslint/js';

// What GJS and GNOME Shell define for every file.
const globals = {};
for (const name of ['ARGV', 'TextDecoder', 'TextEncoder', 'clearTimeout', 'console', 'global', 'imports', 'log', 'logError', 'print', 'printerr', 'setTimeout'])
    globals[name] = 'readonly';

export default [
    {ignores: ['build/', 'node_modules/']},
    js.configs.recommended,
    {
        languageOptions: {globals},
        rules: {
            'array-callback-return': 'error',
            'eqeqeq': 'error',
            'no-constructor-return': 'error',
            'no-new-wrappers': 'error',
            'no-self-compare': 'error',
            'no-template-curly-in-string': 'error',
            'no-throw-literal': 'error',
            'no-unmodified-loop-condition': 'error',
            'no-unreachable-loop': 'error',
            'no-unused-vars': ['error', {
                argsIgnorePattern: '^_',
                caughtErrorsIgnorePattern: '^_',
                destructuredArrayIgnorePattern: '^_',
                varsIgnorePattern: '^_',
            }],
        },
    },
];
