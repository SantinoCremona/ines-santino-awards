# 🏆 Inés & Santino Awards

App web (PWA) para la entrega de premios entre Inés y Santino. Votación en tiempo real desde dos celulares, revelaciones sincronizadas y desempate por el "Jurado Supremo" (Claude, desde una conversación normal).

- **Frontend:** HTML/CSS/JS estático (empaquetado con esbuild) en `docs/`, publicado con GitHub Pages.
- **Backend:** Firebase Firestore (plan gratuito). Toda la gala vive en `galas/{CÓDIGO}`; las fotos, en `galas/{CÓDIGO}/photos/{ines|santino}`.

## Desarrollo
```bash
npm install
npx firebase emulators:start --only firestore --project demo-awards   # emulador local
node build.mjs && node serve.mjs                                        # http://localhost:5173 usa el emulador
node tools/e2e.cjs                                                      # prueba con dos "celulares"
```
En producción, completar `src/config.js` con la configuración web de Firebase, correr `node build.mjs` y subir `docs/`.

Reglas de seguridad: `firestore.rules` (pegarlas en Firebase → Firestore → Reglas).
