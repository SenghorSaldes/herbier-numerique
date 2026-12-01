# Herbarium — OCR Gemini 3.5 Flash-Lite

Cette version remplace Tesseract par Gemini 3.5 Flash-Lite pour l'analyse OCR. L'application conserve le reste du projet et les fiches IndexedDB. Une connexion Internet est nécessaire pour analyser une fiche.

## Configuration obligatoire (une seule fois)

La clé Gemini ne doit jamais être placée dans `app.js`, dans GitHub ou dans le navigateur. Le dossier `gemini-worker` contient un proxy Cloudflare Worker qui garde la clé côté serveur.

1. Crée une clé dans [Google AI Studio](https://aistudio.google.com/apikey). Vérifie que le modèle `gemini-3.5-flash-lite` est disponible pour ton projet.
2. Crée un Worker Cloudflare et colle le contenu de `gemini-worker/worker.js` (ou déploie le dossier avec Wrangler).
3. Dans les paramètres du Worker, ajoute le secret `GEMINI_API_KEY` avec ta clé Google.
4. Ajoute la variable `ALLOWED_ORIGIN` avec l'origine exacte de ton application, par exemple `https://toncompte.github.io` (sans chemin). Pour un domaine personnalisé, indique son origine exacte.
5. Déploie le Worker. Son URL sera de la forme `https://herbarium-gemini-ocr.<ton-compte>.workers.dev`.
6. Dans `app.js`, remplace `https://REMPLACER-PAR-URL-DU-WORKER/api/scan` dans `GEMINI_API_ENDPOINT` par l'URL réelle du Worker suivie de `/api/scan`.
7. Publie ensuite les fichiers de l'application sur GitHub comme d'habitude.

## Fonctionnement

- Une seule photo de la fiche entière.
- Gemini 3.5 Flash-Lite reçoit l'image et renvoie des champs JSON.
- Le prompt impose de ne reprendre que les valeurs visiblement surlignées en jaune.
- Nom commun, nom botanique et famille restent manuels.
- L'utilisateur vérifie les champs avant d'enregistrer.
- Aucune clé API n'est exposée dans l'application.

Attention : les requêtes de l'offre gratuite de Gemini peuvent être utilisées par Google pour améliorer ses produits. Ne numérise pas de documents contenant des données personnelles sensibles. Les quotas et la disponibilité du modèle dépendent du compte Google.
