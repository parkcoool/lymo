import path from "path";
import tseslint from "typescript-eslint";
import reactPlugin from "eslint-plugin-react";
import importPlugin from "eslint-plugin-import";
import { defineConfig } from "eslint/config";
import expoConfig from "eslint-config-expo/flat.js";

// Resolve workspace projects from this file even when Expo launches ESLint
// inside apps/frontend or an editor starts at a package directory.
const root = import.meta.dirname;
const project = workspace => path.join(root, workspace, "tsconfig.json");

export default defineConfig([
  // 빌드 결과물, 모듈 디렉토리 및 설정 파일 무시
  {
    ignores: ["**/build", "**/dist", "**/lib", "**/node_modules", "**/.expo", "eslint.config.js"],
  },

  tseslint.configs.recommended,
  importPlugin.flatConfigs.recommended,

  // 공통 설정
  {
    files: ["**/*.{ts,mts,cts,tsx}"],
    rules: {
      "@typescript-eslint/no-empty-object-type": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "import/no-named-as-default": 0,

      // import 정렬 설정
      "import/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", "parent", "sibling", "index"],
          pathGroups: [
            {
              pattern: "react",
              group: "external",
              position: "before",
            },
            {
              pattern: "@/**",
              group: "internal",
              position: "after",
            },
          ],
          "newlines-between": "always",
          alphabetize: {
            order: "asc",
            caseInsensitive: true,
          },
        },
      ],
    },
    settings: {
      "import/resolver": {
        typescript: {
          project: [
            project("apps/frontend"),
            project("apps/functions"),
            project("packages/schemas"),
          ],
          noWarnOnMultipleProjects: true,
          alwaysTryTypes: true,
        },
        node: {
          extensions: [".js", ".jsx", ".ts", ".tsx"],
          paths: [root],
        },
      },
    },
  },

  // frontend 전용 설정
  {
    files: ["apps/frontend/**/*.{ts,mts,cts,tsx}"],
    extends: [
      {
        ...reactPlugin.configs.flat.recommended,
        settings: {
          react: {
            version: "detect",
          },
        },
      },
      expoConfig,
    ],
    languageOptions: {
      parserOptions: {
        project: project("apps/frontend"),
        tsconfigRootDir: root,
      },
    },
    settings: {
      "import/resolver": {
        typescript: {
          project: project("apps/frontend"),
          alwaysTryTypes: true,
        },
        node: {
          extensions: [".js", ".jsx", ".ts", ".tsx"],
          paths: [path.join(root, "apps/frontend")],
        },
      },
    },
    rules: {
      "react/react-in-jsx-scope": "off",
    },
  },

  // functions 전용 설정
  {
    files: ["apps/functions/**/*.{ts,mts,cts,tsx}"],
    languageOptions: {
      parserOptions: {
        project: project("apps/functions"),
        tsconfigRootDir: root,
      },
    },
    settings: {
      "import/resolver": {
        typescript: {
          project: project("apps/functions"),
          alwaysTryTypes: true,
        },
        node: {
          extensions: [".js", ".jsx", ".ts", ".tsx"],
          paths: [path.join(root, "apps/functions")],
        },
      },
    },
  },
]);
