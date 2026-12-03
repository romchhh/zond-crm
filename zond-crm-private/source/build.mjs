import {build} from "esbuild";
import {fileURLToPath} from "node:url";
process.chdir(fileURLToPath(new URL(".",import.meta.url)));
await build({entryPoints:["app/client.tsx"],outfile:"../../crm/assets/app.js",bundle:true,minify:true,define:{"process.env.NODE_ENV":'"production"'},external:["/brand/*"],jsx:"automatic",target:["es2022"],logLevel:"info"});
