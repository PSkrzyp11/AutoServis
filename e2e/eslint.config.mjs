import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const noCommentsRule = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow comments, code must explain itself" },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({
            loc: comment.loc,
            message: "Comments are not allowed in this repository.",
          });
        }
      },
    };
  },
};

export default defineConfig([
  ...tseslint.configs.recommended,
  {
    plugins: { autoservis: { rules: { "no-comments": noCommentsRule } } },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    rules: {
      "autoservis/no-comments": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  globalIgnores(["node_modules/**", "playwright-report/**", "test-results/**"]),
]);
