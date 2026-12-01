# Modifications — Herbarium PWA scanner

## Scanner et formulaire
- Ajout du flux « joindre les photos sans OCR » pour permettre la saisie manuelle même lorsque le moteur OCR n'est pas disponible.
- Ajout du recadrage par marges, de la rotation par quart de tour et du redressement fin (±8°).
- Ajout d'une amélioration légère du contraste avant OCR, en conservant les couleurs pour analyser le surlignage jaune.
- Conservation des photos originales des fiches papier dans `paperScans` sur le même objet plante.
- Extraction prudente des champs portant des libellés, des mois jaunes reconnus et des mots surlignés à vérifier.
- Ajout d'un avertissement explicite sur la qualité limitée de la reconnaissance manuscrite.

## Données et compatibilité
- Conservation de `herbarium-db` et du magasin `plants` existant.
- Champs botaniques facultatifs conservés dans le même objet plante.
- Préservation des propriétés préexistantes lors d'une modification de fiche.
- Ajout du champ de formulaire « Autres caractéristiques » qui manquait dans l'archive tout en étant utilisé par le code.
- Cache statique du service worker incrémenté pour déclencher la mise à jour des fichiers de l'application.

## Vérifications effectuées
- Vérification syntaxique JavaScript (`node --check app.js` et `node --check sw.js`).
- Validation JSON du manifeste.
- Contrôle des identifiants HTML (pas de doublon ; sélecteurs statiques présents, hors éléments générés dynamiquement pour les quiz).
- Test unitaire isolé du parseur OCR sur un exemple français avec mois surlignés.

## Limites restantes
- Première utilisation de Tesseract.js et du modèle français : connexion Internet nécessaire.
- Pas de moteur spécialisé manuscrit ni de service cloud intégré.
- Pas de détection automatique des coins ni de correction de perspective ; cadrage et redressement sont manuels.
- Détection du jaune basée sur les zones de mots OCR, donc les cases cochées isolées peuvent ne pas être détectées.
