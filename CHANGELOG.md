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

## Correctif scanner — 1er décembre 2026

- Clarification : face 1 et face 2 sont deux parties d’une même fiche botanique, associées à une seule plante.
- Extraction OCR plus tolérante aux libellés sans ponctuation, aux valeurs sur la ligne suivante et aux tableaux simples.
- Affichage du nombre de champs préremplis et de la liste des champs concernés.
- Affichage du texte brut OCR quand l’extraction automatique ne trouve pas de champ, pour permettre une vérification manuelle.
- Suppression d’une correspondance trop large (« type ») qui pouvait remplir le mauvais champ.
- Incrément du cache PWA pour forcer le chargement du correctif.

## Reconnaissance ciblée sur les surlignages jaunes — 1er décembre 2026

- Le texte non surligné n'est plus utilisé comme donnée de la plante : il sert uniquement à repérer les rubriques de la fiche.
- Les mots détectés dans les zones jaunes sont associés aux champs selon la rubrique et la position sur la fiche descriptive.
- Les mois surlignés sont associés à leur position dans la rangée des 12 mois lorsque l'OCR les distingue.
- Les champs d'identification du recto (nom commun, nom botanique, famille) restent vides puisqu'ils ne sont pas surlignés sur le modèle fourni.
- Cache PWA incrémenté en v5.


## Correctif — fiche sur une seule page
- Suppression du second emplacement d’import et des commandes de rotation de la seconde face.
- Le scanner accepte désormais une seule photo, utilisée pour l’OCR et conservée avec la fiche botanique.
- Mise à jour du cache PWA.


## Correctif scanner — fiche unique sans cadrage manuel
- Suppression des quatre réglages de sélection des bords (haut, droite, bas, gauche) et du redressement fin.
- Le scanner affiche une seule prévisualisation de la page entière et analyse cette image sans demander de sélectionner des zones.
- La rotation à 90° reste disponible en option.
- Incrémentation du cache PWA pour forcer le chargement de cette interface corrigée.


## Correctif scanner — fiche unique
- Le scanner affiche un seul champ d'importation et un seul bouton de rotation.
- Version du cache PWA portée à v8 et vérification de mise à jour du service worker au démarrage.


## Scanner OCR v11
- Détection du surlignage jaune élargie autour des mots OCR pour inclure le fond surligné.
- Séparation des colonnes gauche et droite pendant le regroupement des mots.
- Association corrigée des champs de sol, pH, feuillage, floraison, fruits, rusticité, croissance et port.
- Reconnaissance des mois de floraison sur le modèle de fiche fourni.
- Deuxième lecture agrandie de la ligne « Hauteur » pour récupérer les valeurs surlignées.
- Correction de la variable du texte OCR brut affiché après analyse.

## v12
- Remplacement de Tesseract par Gemini 3.5 Flash-Lite pour l’analyse de la fiche entière.
- Extraction structurée limitée aux valeurs visiblement surlignées en jaune.
- Ajout d’un proxy Cloudflare Worker pour protéger la clé API.

## Formulaire — listes déroulantes à choix multiples
- Ajout de menus déroulants à cases à cocher pour l'habitat, les couleurs, le type de sol, l'exposition, la propagation, le port, le feuillage, les couleurs florales, les mois de floraison et les usages horticoles.
- Ajout de valeurs personnalisées dans chaque liste.
- Conservation des valeurs sous forme de texte séparé par des points-virgules dans les propriétés existantes : aucune migration IndexedDB nécessaire.
- Les anciennes valeurs déjà enregistrées sont relues et affichées dans les sélections, y compris les valeurs personnalisées.
- Normalisation des choix reconnus vers les libellés de la liste, sans modifier les champs libres.
- Actualisation du cache PWA (`herbarium-static-v13`).



## Classement botanique par grandes catégories
- Ajout d'une grande catégorie indépendante du champ historique « Type de plante » : arbres, arbustes, grimpantes, herbacées, graminées, fougères, aquatiques, succulentes et autres végétaux.
- Ajout de filtres visuels avec le nombre de fiches par catégorie dans la collection.
- Affichage de la catégorie sur les cartes et dans le détail des fiches.
- Les fiches existantes restent intactes et apparaissent dans « À classer » jusqu'à leur classement manuel.
- Aucun changement de structure IndexedDB ; cache PWA incrémenté en v14.
