const apiTsconfig = "<rootDir>/apps/api/tsconfig.json";
module.exports = {
  testTimeout: 25_000,
  projects: [
    {
      displayName: "unit",
      testEnvironment: "node",
      testMatch: ["<rootDir>/**/*.unit.spec.ts"],
      transform: { "^.+\\.tsx?$": ["ts-jest", { tsconfig: apiTsconfig }] },
    },
    {
      displayName: "integration",
      testEnvironment: "node",
      testMatch: ["<rootDir>/apps/api/test/**/*.integration.spec.ts"],
      transform: { "^.+\\.tsx?$": ["ts-jest", { tsconfig: apiTsconfig }] },
    },
  ],
};
