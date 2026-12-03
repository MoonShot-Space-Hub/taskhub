// Stand-in for the "server-only" package in tests. That package's only job is to
// throw if ever bundled into client code — a real safeguard in the Next.js build,
// but meaningless (and actively in the way) under Vitest, which isn't part of that
// client/server bundling split at all. Aliased in vitest.config.mts so any
// src/server/*.ts file (which all start with `import "server-only"`) can be
// imported directly in a test.
export {};
