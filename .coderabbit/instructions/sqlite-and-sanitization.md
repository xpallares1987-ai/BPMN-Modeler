# SQLite Persistence, Sanitization & Workers Guidelines

When reviewing `src/lib/sqlite/**`, `src/lib/sqlitePersistence.ts`, `src/lib/uploadSanitizer.ts`, `src/lib/bundleImport.ts`, or `src/workers/**`:

- Verify that all SQLite queries use parameterized statements and preserve schema/migration integrity.
- Audit `uploadSanitizer.ts` and `bundleImport.ts` for XSS, XXE, prototype pollution, zip-slip path traversal, and decompression bomb limits on uploaded BPMN/DMN/Form/ZIP files.
- Ensure Web Workers (`src/workers/*.worker.ts`) handle malformed messages gracefully and avoid blocking or leaking memory on large Monte Carlo or BPMN simulation runs.
