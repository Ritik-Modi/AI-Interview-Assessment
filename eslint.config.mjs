import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Project ignores: deps live in node_modules.nosync (iCloud workaround),
    // cloned datasets in data/, and any design-system export dropped in the repo.
    "node_modules.nosync/**",
    "data/**",
    "coverage/**",
    // Executor build output, and harness scripts that run inside Piston (CommonJS, not app code).
    "executor/dist/**",
    "agent/dist/**",
    // Playwright e2e output and its separate Next build folder.
    ".next-e2e/**",
    "test-results/**",
    "playwright-report/**",
    "executor/harness/**",
    "InterviewAI Design System/**",
  ]),
]);

export default eslintConfig;
