module.exports = {
  preset: "jest-expo",
  // Reanimated 4 ships a resolver so its native-only worklets code loads under jest.
  resolver: require.resolve("react-native-reanimated/jest/resolver"),
  setupFilesAfterEnv: ["<rootDir>/test/setup.ts"],
  testPathIgnorePatterns: ["/node_modules/", "/dist/"],
};
