// @ts-check
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

module.exports = tseslint.config(
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      complexity: ["error", { max: 10 }],
    },
  },
  {
    files: ["src/app/features/**/*.ts", "src/app/core/services/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@angular/common/http",
              message:
                "Non usare HttpClient fuori da core/gateway/: iniettare CHAT_CONCIERGE_GATEWAY, BACKOFFICE_DOCUMENTS_GATEWAY o ChatStateService.",
            },
          ],
          patterns: [
            {
              group: ["**/core/dto/*", "../dto/*", "./dto/*"],
              message:
                "Non importare DTO wire fuori da core/gateway/: usare i modelli di dominio UI in core/models/.",
            },
            {
              group: ["**/http-concierge.gateway*", "**/mock-concierge.gateway*"],
              message:
                "Non dipendere dagli adapter concreti (DIP): iniettare il token astratto da core/gateway/concierge.gateway.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  }
);
