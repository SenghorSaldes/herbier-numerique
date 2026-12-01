# Herbarium — PWA botanique

## Contenu
- `index.html` : structure des écrans
- `styles.css` : design responsive
- `app.js` : fiches, IndexedDB, photos et quiz
- `manifest.webmanifest` : configuration installable
- `sw.js` : cache de l'application pour le mode hors connexion
- `icons/` : icônes de l'application

## Lancer en local sur PC
Un service worker nécessite un contexte sécurisé (HTTPS ou localhost). Depuis le dossier du projet :

```bash
python -m http.server 8000
```

Puis ouvrir `http://localhost:8000` dans Chrome.

## Installer sur Android
1. Héberger le dossier sur un site HTTPS (par exemple GitHub Pages).
2. Ouvrir l'adresse HTTPS dans Chrome sur Android.
3. Menu ⋮ > Installer l'application (ou Ajouter à l'écran d'accueil).
4. Lancer l'application une première fois avec une connexion.

## Stockage et sauvegarde
Les fiches et images sont stockées dans IndexedDB sur l'appareil et le navigateur utilisés. Elles ne sont pas synchronisées entre appareils et peuvent être perdues si les données du site sont effacées ou si le navigateur est réinitialisé.

**À faire avant un usage régulier :** ajouter une fonction d'export/import de sauvegarde (JSON + images), puis tester la restauration. Cette première version ne possède pas encore cette fonction.

## Limites de cette première version
- Le quiz vrai/faux utilise les informations réellement saisies dans les fiches et fabrique une proposition fausse en niant l'affirmation vraie. Il ne génère pas encore de distracteurs botaniques complexes.
- La reconnaissance photo accepte le nom commun ou le nom scientifique saisi dans la fiche.
- Les données restent locales : pas de compte, serveur ni synchronisation.
- Google Fonts est facultatif pour l'apparence ; en mode hors ligne, une police système de remplacement sera utilisée.
