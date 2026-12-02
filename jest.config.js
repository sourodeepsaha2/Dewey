/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/packages', '<rootDir>/apps', '<rootDir>/evals', '<rootDir>/loadtests'],
  testMatch: ['**/*.test.ts', '**/*.spec.ts', '**/*.test.tsx'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.base.json' }],
  },
  moduleNameMapper: {
    '^@dewey/shared$': '<rootDir>/packages/shared/src',
    '^@dewey/shared/(.*)$': '<rootDir>/packages/shared/src/$1',
  },
  clearMocks: true,
  restoreMocks: true,
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json', 'node'],
  collectCoverageFrom: [
    '**/src/**/*.ts',
    '!**/src/**/*.d.ts',
    '!**/src/**/index.ts',
    '!**/node_modules/**',
    '!**/dist/**',
  ],
};
