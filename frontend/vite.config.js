import {defineConfig} from "vite"; import react from "@vitejs/plugin-react"; import tw from "@tailwindcss/vite"
export default defineConfig({plugins:[react(),tw()],build:{outDir:"../static",emptyOutDir:true},server:{proxy:{"/documents":"http://localhost:8000","/semantic":"http://localhost:8000","/settings":"http://localhost:8000","/compare":"http://localhost:8000"}}})
