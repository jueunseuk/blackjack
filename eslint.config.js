import globals from "globals";
import react from "eslint-plugin-react";

export default [
    { ignores: ["dist/**", "node_modules/**"] },
    {
        files: ["**/*.{js,jsx}"],
        languageOptions: { globals: { ...globals.browser, ...globals.node }, parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: { react },
        rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_" }], "no-undef": "error", "no-var": "error", "prefer-const": "error", "react/jsx-uses-vars": "error" }
    }
];
