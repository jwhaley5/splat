import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    // "@/" means src/, from tsconfig.json's paths, so the editor, tsc, the build and the tests agree.
    resolve: { tsconfigPaths: true },
    plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
    server: {
        // Cognito accepts plain-http sign-in callbacks only for localhost, so not 127.0.0.1.
        host: "localhost",
        port: 5173,
        strictPort: true,
    },
    test: {
        include: ["src/**/*.test.ts"],
    },
});
