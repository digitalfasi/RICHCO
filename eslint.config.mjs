import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Admin console: plain <img> previews of Storage files are intended; terse `cond ? a() : b()` handlers are used in click handlers.
    files: ["src/components/admin/**", "src/app/(admin)/**"],
    rules: {
      "@next/next/no-img-element": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      // editors copy freshly fetched server data into editable form state inside effects (intentional)
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
