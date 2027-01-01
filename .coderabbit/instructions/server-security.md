# Server & AI Route Security Guidelines (`server.ts`, `server/**`)

When reviewing `server.ts` or files matching `server/**`:

- Verify that `aiRouteProtection.ts` and `syncRouteProtection.ts` enforce rate limiting, payload size caps, and origin/token checks before invoking Gemini or sync handlers.
- Confirm `securityHeaders.ts` preserves strict CSP, HSTS, and anti-clickjacking headers without weakening defaults.
- Ensure Gemini API keys and environment variables are never logged, serialized to client responses, or exposed in error messages.
- Flag any unvalidated user input passed into `geminiChat.ts` or `geminiRuleGenerator.ts` that could cause prompt/XML injection or unhandled JSON parsing failures.
