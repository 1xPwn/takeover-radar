import { defineConfig } from '@caido-community/dev';
import tailwindcss from "@tailwindcss/vite";
import vue from '@vitejs/plugin-vue';
import path from "path";

const id = "takeover-radar";
export default defineConfig({
  id,
  name: "Takeover Radar",
  description: "Find dangling DNS records and subdomain takeover candidates with DNS resolution and HTTP fingerprinting",
  version: "1.0.1",
  author: {
    name: "MNM",
    email: "tc-mnm@hotmail.com",
    url: "https://github.com/1xPwn",
  },
  plugins: [
    {
      kind: "backend",
      id: "backend",
      root: "packages/backend",
      assets: ["./packages/backend/assets"],
    },
    {
      kind: 'frontend',
      id: "frontend",
      root: 'packages/frontend',
      backend: {
        id: "backend",
      },
      vite: {
        plugins: [vue(), tailwindcss()],
        build: {
          rollupOptions: {
            external: [
              '@caido/frontend-sdk',
              "@codemirror/autocomplete",
              "@codemirror/commands",
              "@codemirror/language",
              "@codemirror/lint",
              "@codemirror/search",
              "@codemirror/state",
              "@codemirror/view",
              "@lezer/common",
              "@lezer/highlight",
              "@lezer/lr",
              "vue",
            ]
          }
        },
        resolve: {
          alias: [
            {
              find: "@",
              replacement: path.resolve(__dirname, "packages/frontend/src"),
            },
          ],
        }
      }
    }
  ]
});
