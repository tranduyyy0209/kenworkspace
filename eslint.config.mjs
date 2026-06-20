import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import unusedImports from "eslint-plugin-unused-imports";

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        plugins: {
            "unused-imports": unusedImports,
        },
        rules: {
            "react-hooks/set-state-in-effect": "off",
            "@typescript-eslint/no-unused-vars": "off",
            "unused-imports/no-unused-imports": "warn",
            "unused-imports/no-unused-vars": [
                "warn",
                {
                    args: "after-used",
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    caughtErrorsIgnorePattern: "^_",
                    ignoreRestSiblings: true,
                },
            ],
        },
    },
    globalIgnores([
        ".next/**",
        ".netlify/**",
        ".claude/**",
        "out/**",
        "build/**",
        "next-env.d.ts",
        "lib/**/*-generated/**",
        "lib/listening_transcripts.ts",
        "lib/reading-data.ts",
        "public/engines/**",
        "public/pdf.worker.min.mjs",
        "public/sw.js",
    ]),
]);
export default eslintConfig;
