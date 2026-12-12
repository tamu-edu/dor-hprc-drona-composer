module.exports = {
  testEnvironment: 'jsdom',
  // Jest's default is one worker per core, which exceeds the memory limit on shared login nodes.
  maxWorkers: 4,
  moduleNameMapper: {
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy'
  },
  setupFilesAfterEnv: ['<rootDir>/src/setupTests.js'],
  testMatch: ['**/__tests__/**/*.test.js'],
  transform: {
    '^.+\\.(js|jsx)$': 'babel-jest',  // Changed this line from babel-loader to babel-jest
    '\\.ya?ml(\\.template)?$': '<rootDir>/jest.yamlTransform.js'
  },
  collectCoverageFrom: [
    "src/**/*.{js,jsx}",
    "!src/index.js",
    "!**/node_modules/**",
  ],
};
