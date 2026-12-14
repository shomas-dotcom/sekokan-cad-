import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// acad-ts（DWG）はクラス名で DXF の種類を判定するため、圧縮後もクラス名・関数名を残す
const keepNames = { output: { keepNames: true } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: { rolldownOptions: keepNames },
  worker: { format: 'es', rolldownOptions: keepNames },
});
