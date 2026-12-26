import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The backend only accepts requests from this address, so don't pick another port.
  server: { port: 5173, strictPort: true },
});
