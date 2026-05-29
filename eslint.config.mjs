import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        rules: {
            "react-hooks/set-state-in-effect": "off",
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
    ]),
]);
export default eslintConfig;
