# Audit vérifié et plan V2

Établi le 22 décembre 2026 sur le commit `173880d`.

> **État au 22 décembre 2026.** Les trois étapes du plan sont réalisées dans le code :
> 1.0.1, 2.0.0 et 2.1.0. Les constats ci-dessous décrivent la version 1.0.0 et sont
> conservés comme référence.
>
> Décisions prises : l'identifiant est `iiif-plus` et le nom `IIIF++` ; la licence
> reste celle du fichier `LICENSE` d'origine, Apache 2.0, et non MIT comme proposé en
> section 6 ; la copie locale des détails est activée par défaut.
>
> Le plugin a été essayé dans Obsidian 1.15.1 sous Linux, y compris en mode mobile
> simulé : import, région, ligne de texte, citation, visionneuse, vérification, échange
> d'annotations, renommage, corpus, rafraîchissement, collection interrompue et reprise.
>
> Gallica a été vérifiée sur deux documents par ses nouvelles adresses
> (`openapi.bnf.fr`) : import, texte, région, image et citation. Elle limite les
> manifestes à cinq par minute, ce qui rend lents les imports de grandes collections.
>
> Reste à faire, hors du code : essayer sur un vrai téléphone, Android et iOS (un
> émulateur Android a été tenté, Obsidian s'y fermait avant l'installation du plugin,
> faute d'accélération matérielle) ; publier la version ; la soumettre au catalogue ;
> la faire utiliser par trois à cinq chercheurs.

## Résumé

La v1.0.0 n'est pas utilisable en l'état, et n'est installable par aucune des trois voies décrites dans le README. Sa fonction centrale, l'insertion d'une région, est bloquée pour tous les utilisateurs. Plusieurs défauts perdent ou altèrent des données sans message. L'architecture (noyau TypeScript séparé d'Obsidian, sans serveur) mérite d'être gardée.

Le plan tient en trois étapes : une version 1.0.1 qui marche et qui est publiée, une V2.0 limitée à un seul objet nouveau (le fragment citable et vérifiable), puis une V2.1 qui relie le texte OCR à l'image. Le reste attend des usages réels.

## Méthode et limites

Les 262 tests et la compilation passent. Les vraies modales ont été exécutées dans Chromium et les vraies commandes sur un coffre simulé, avec une imitation de l'API Obsidian. Le parseur a été passé sur 33 ressources IIIF téléchargées (Bodleian, Vatican, e-codices, Cambridge, MDZ, Wellcome, Getty, Harvard, Yale, Stanford, NLS, Internet Archive, Art Institute of Chicago, cookbook IIIF).

Niveaux de preuve utilisés plus bas :

- **Exécuté** : le code du dépôt a produit le défaut.
- **Serveur** : une institution réelle a répondu ainsi.
- **Lu** : déduit du code ou d'une documentation, non exécuté.

Rien n'a été testé dans une vraie instance d'Obsidian ni sur mobile. Gallica et la Library of Congress refusaient les requêtes depuis l'environnement de test : ce qui concerne Gallica vient de la documentation de la BnF.

## 1. Défauts bloquants (P0)

| # | Défaut | Preuve | Où |
| --- | --- | --- | --- |
| 1 | **Insertion de région impossible.** Après le tracé, « Next » reste désactivé. Revenir en arrière efface la sélection : il n'existe aucun contournement. | Exécuté | `RegionPickerModal.ts:340` |
| 2 | **Petits détails refusés par les serveurs Image API 3.** Le plugin demande toujours 800 px de large. Un détail plus étroit est un agrandissement, interdit sans le préfixe `^`. Getty et iiif.io répondent 400 ; Getty accepte 801 px et refuse 799. | Serveur | `region-snippet.ts:31` |
| 3 | **Région calculée dans le mauvais repère.** Les coordonnées sont celles du canvas, l'URL attend celles de l'image. À Chicago, le canvas fait 843×565 et l'image 9310×6237 : la moitié droite devient `422,0,421,283`. | Exécuté (calcul) | `RegionPickerModal.ts:261`, `:359` |
| 4 | **Fiches au YAML invalide.** Un retour à la ligne ou un titre commençant par `- ` ou `? ` rend tout l'en-tête illisible, donc aussi `iiif_manifest`. Le manifeste réel de Harvard testé échoue (deux bibliothèques YAML concordent). | Exécuté | `frontmatter.ts:47-62` |
| 5 | **L'index d'une collection écrase une fiche** si un manifeste porte le titre de la collection, cas banal pour un périodique. Le rapport annonce « imported ». | Exécuté | `importCollection.ts:53`, `:70` |
| 6 | **Homonymes perdus à l'import d'une collection.** Trois manifestes « Bible » importés en parallèle : un seul est créé. | Exécuté, coffre simulé | `importManifest.ts:45` |
| 7 | **Le rafraîchissement ne peut pas signaler un canvas supprimé.** L'ancien état est reconstruit depuis le nouveau. Deux canvas retirés, ou tous les identifiants remplacés : « aucun changement ». | Exécuté | `refreshManifest.ts:66-68` |

**Attention à la correction du n° 3.** Lire les dimensions dans le manifeste casserait Wellcome : le corps y déclare 1338×1845, alors que l'image native fait 2569×3543, comme le canvas. Seul `info.json` fait foi.

## 2. Défauts graves (P1)

### Données et provenance

| # | Défaut | Preuve | Où |
| --- | --- | --- | --- |
| 8 | Rafraîchir remplace le titre par la métadonnée « Title », puis annonce un changement à chaque passage (Vatican, MDZ). | Exécuté | `refreshManifest.ts:133` |
| 9 | Rafraîchir écrase la date d'import initiale, et toute propriété corrigée par le chercheur si le manifeste la fournit. | Exécuté (date), lu (reste) | `refreshManifest.ts:126-135` |
| 10 | Modifier l'URL pendant le chargement importe le manifeste A avec l'adresse B. | Exécuté | `ImportManifestModal.ts:41-45`, `:172` |
| 11 | La miniature locale d'un homonyme écrase celle de la première fiche. | Exécuté | `importManifest.ts:56` |
| 12 | La miniature locale ne s'affiche pas dès que le titre contient une espace : le lien Markdown n'est pas encodé. | Exécuté (CommonMark) | `builder.ts:84` |
| 13 | Réimporter la même URL crée un doublon. L'identifiant déclaré du manifeste n'est pas conservé. | Exécuté | `importManifest.ts:43-45` |
| 14 | `place` reçoit le lieu de conservation : e-codices donne « St. Gallen » alors que l'origine est « Bobbio (?) ». L'exemple de requête du README porte sur ce champ. | Exécuté | `metadata-enrichment.ts:13` |
| 15 | L'harmonisation des métadonnées échoue souvent : `date` et `creator` ne sont reconnus que pour 3 institutions sur 12, et rien ne l'est pour MDZ ni Wellcome. | Exécuté | `metadata-enrichment.ts:11-38` |

### Annotations

| # | Défaut | Preuve | Où |
| --- | --- | --- | --- |
| 16 | L'import perd sans message les annotations dont la source est un objet (forme de Mirador et du cookbook) : 304 annotations lues, 0 conservée. Idem pour les cibles multiples et les listes v2. | Exécuté | `parse.ts:91-93` |
| 17 | L'import perd la région si le sélecteur est une liste, un SVG, un pourcentage ou contient des décimales (Annotorious). | Exécuté | `parse.ts:96`, `:128` |
| 18 | L'export ignore les images dont la légende contient un crochet, sans les compter. Bodleian : 84 libellés sur 84 sont concernés, 0 image sur 3 exportée. | Exécuté | `extract.ts:16` |
| 19 | Ces mêmes libellés produisent `![[f. 1 …]](…)`, qu'Obsidian devrait lire comme un lien interne. | Lu | `canvas-snippet.ts:62` |
| 20 | La miniature d'en-tête est exportée comme annotation vide, et la taille d'affichage (`\|300`) entre dans le commentaire. | Exécuté | `build.ts:47` |
| 21 | Aller-retour non fidèle : l'identifiant change et l'image passe en taille maximale. | Exécuté | `build.ts:70`, `importAnnotations.ts:123` |
| 22 | L'export se limite au manifeste de la note active. | Lu | `exportAnnotations.ts:28` |

### Compatibilité IIIF et OCR

| # | Défaut | Preuve | Où |
| --- | --- | --- | --- |
| 23 | N'importe quelle ressource passe pour un manifeste : la collection e-codices devient une fiche à 0 canvas. | Exécuté | `parser.ts:77` |
| 24 | `Choice` (imagerie multispectrale), compositions et membres de collection v2 (`members`) ignorés. | Exécuté | `parser.ts:248`, `:340` |
| 25 | Une langue déclarée en chaîne simple fait échouer l'import ; `fr` ne reconnaît pas `fr-FR`. | Exécuté | `language.ts:96-99` |
| 26 | Le hOCR de Tesseract sort à raison d'un mot par ligne (guillemets simples non gérés). | Exécuté | `hocr.ts:20` |
| 27 | L'ALTO perd ses coordonnées et coupe les césures : « cathé / drale », alors que `SUBS_CONTENT` donne le mot. | Exécuté | `alto.ts:25` |
| 28 | Seul `seeAlso` est lu. Pour Internet Archive, l'unique « transcription » proposée est un journal technique ; le vrai texte est dans `rendering` et `annotations`. | Exécuté | `detect.ts:39` |

### Réseau et sécurité

| # | Défaut | Preuve | Où |
| --- | --- | --- | --- |
| 29 | Manifeste retéléchargé à chaque commande, sans cache, reprise ni gestion du 429. La BnF limite les manifestes v3 à 5 par minute et par IP : la sixième insertion échoue, et 100 documents demandent au moins 20 minutes. | Lu | `resolveManifest.ts:24`, `fetcher.ts` |
| 30 | Ouvrir le sélecteur sur 548 canvas déclenche environ 500 requêtes d'images. Le quota image v3 de Gallica est de 100 par minute. | Exécuté | `RegionPickerModal.ts:176` |
| 31 | Les textes distants entrent bruts dans la note. Un résumé peut contenir un bloc `dataviewjs`, exécuté si l'utilisateur a activé cette option de Dataview. | Exécuté (insertion), lu (exécution) | `builder.ts:89` |

## 3. Interface, distribution, dette (P2)

**Interface.** Les quatre autres fenêtres de saisie d'URL (région, canvas, transcription, collection) gardent leur bouton désactivé ; la touche Entrée fonctionne. L'explorateur de canvas affiche deux barres de boutons, dont une périmée. Chaque sélection y reconstruit la grille et fait perdre le focus clavier. Un canvas sans dimensions provoque une erreur. L'import de collection ne s'annule pas. *(Exécuté, sauf le dernier point.)*

**Noms de fichiers.** La limite est de 200 caractères et non d'octets : un long titre japonais échoue (603 octets). « MS 1/23 » et « MS 12/3 » deviennent tous deux « MS 123 ». *(Exécuté.)*

**Distribution.**

- Aucune Release ni étiquette : l'installation manuelle, BRAT et le catalogue sont tous trois inopérants. Le README annonce pourtant une version stable et une soumission en cours.
- L'identifiant `obsidian-iiif` est interdit par Obsidian. Il faut le changer avant la première publication.
- `RELEASE.md` décrit une procédure remplacée en mai 2026 : la soumission passe par community.obsidian.md, avec analyse automatique de chaque version. L'étiquette doit être `1.0.0`, pas `v1.0.0`.
- `minAppVersion` vaut 1.4.0 alors que `processFrontMatter` date de 1.4.4.
- `innerHTML`, titres `h2`/`h3` dans les réglages et styles en ligne contreviennent aux consignes. L'usage du réseau doit figurer dans le README.
- Licence contradictoire : MIT dans le README et `package.json`, Apache 2.0 dans `LICENSE`.

**Tests.** La couverture affichée est de 98,9 % des lignes, mais elle ne porte que sur le noyau : aucune commande ni fenêtre n'est jamais chargée. Tous les manifestes de test sont fabriqués à la main, d'où l'écart avec les données réelles.

**Dette.** `formatError` existe en onze exemplaires, l'étape « URL puis chargement » en quatre, et `parseIIIF` n'est jamais appelé.

## 4. Ce que ce contrôle change à l'audit initial

L'audit initial voit juste sur l'essentiel : fragments absents du modèle, bouton bloqué, rafraîchissement trompeur, ALTO aplati, licence. Quatre points sont à corriger :

- **Version de l'Image API déduite de Presentation** : sans effet aujourd'hui, car les URL produites sont identiques dans les deux versions. Le vrai défaut est l'agrandissement (n° 2).
- **Soumission par PR au catalogue** : procédure abandonnée.
- **Cinq types d'objets** : trop pour une première V2. Deux suffisent (voir plus bas).
- **Quatre phases et une dizaine d'évolutions** : l'atlas, le graphe d'arguments, l'IA et les exports sémantiques n'ont encore aucun utilisateur pour les justifier.

Il confirme en revanche la piste `@iiif/parser` : la version 4.0.7 (MIT) lit sans erreur les 33 ressources du corpus et contient déjà un module Presentation 4. Avec `@iiif/helpers`, elle ajoute 39 Ko compressés.

## 5. Plan consolidé

### Étape 1 : 1.0.1, un plugin qui marche et qui s'installe

1. **Banc d'essai d'abord.** Imitation de l'API Obsidian, modales dans Chromium, commandes sur coffre simulé, manifestes réels réduits et datés. Chaque défaut P0 et P1 traité entre par un test qui échoue.
2. **Corriger les P0**, plus les nos 8 à 13, 16 à 20, 23, 25, 26 et 31.
3. **Remplacer le parseur** par `@iiif/parser` derrière les types internes actuels. Cela traite une partie du n° 24.
4. **Lire `info.json`** avant tout recadrage : dimensions natives, taille maximale, refus éventuel. Ne jamais demander plus large que la région.
5. **Un seul client réseau** : cache des manifestes, file par domaine, respect de `Retry-After`.
6. **Publier** : identifiant sans « obsidian », licence tranchée, Release automatisée, README exact.

*Terminé quand* une personne extérieure installe le plugin depuis Obsidian, importe un manuscrit et insère un détail de 200 px venant de Getty, sans aide.

### Étape 2 : V2.0, le fragment citable et vérifiable

Une seule promesse : *un détail d'image cité dans une note peut toujours être retrouvé, vérifié et réutilisé.*

**Deux objets, tous deux des notes Markdown.** La *source* existe déjà ; le *fragment* est nouveau. L'interprétation reste une note ordinaire qui lie le fragment, la relation est un lien Obsidian, le corpus est une vue Bases. Plusieurs lectures d'un même détail coexistent donc sans modèle supplémentaire.

```yaml
type: iiif-fragment
fragment_id: urn:uuid:…
source: "[[Livre d'heures]]"
manifest: https://…/manifest
canvas: https://…/canvas/12
selector: xywh=1250,800,600,900        # repère du canvas, forme standard
image_service: https://…/image/12
image_region: 1250,800,600,900         # pixels natifs, vérifiés par info.json
retrieved: 2026-12-22
manifest_sha256: …
```

Règles de conception :

- **L'en-tête fait autorité.** L'image du corps en est dérivée et reste un lien Markdown standard, lisible sans le plugin.
- **Le manifeste d'origine est conservé** en JSON, avec date et empreinte. Une nouvelle copie n'est gardée que si le contenu change. Le rafraîchissement compare alors deux vrais états et liste les fragments touchés.
- **Une copie locale du détail** est enregistrée, avec un réglage pour la désactiver.
- **Les corrections du chercheur priment** : le rafraîchissement propose, il n'écrase pas.

Fonctions livrées :

- créer un fragment et l'intégrer par `![[…]]` ;
- « Copier la citation » : institution, cote, folio, URL, droits, date ;
- « Ouvrir à cet endroit » dans une visionneuse, par IIIF Content State ;
- exporter et réimporter en Web Annotation à identifiant stable, plusieurs manifestes à la fois ;
- un fichier Bases fourni pour parcourir sources et fragments ;
- sélection en deux temps pour la précision : cadrer, recharger la zone, affiner.

*Terminé quand* ces cinq tests passent : le même fragment sert dans trois notes ; renommer sa fiche ne casse rien ; exporter puis réimporter conserve identifiant et région ; un canvas supprimé en amont signale les fragments concernés ; la note reste lisible hors connexion et plugin désinstallé.

### Étape 3 : V2.1, relier le texte à l'image

Garder blocs, lignes, mots et coordonnées de l'ALTO et du hOCR, lire les annotations `supplementing`, rétablir les césures. Deux gestes seulement : sélectionner une zone donne son texte ; choisir une ligne crée le fragment correspondant. C'est la fonction la plus distinctive, et elle dépend du fragment de la V2.0.

*Terminé quand* une ligne trouvée dans une page de presse devient en deux clics un fragment cité avec son texte.

### Décision entre les étapes 2 et 3

Faire utiliser la V2.0 par trois à cinq chercheurs sur leur propre travail pendant quelques semaines. S'ils ne reviennent pas à leurs fragments, revoir la promesse avant d'ajouter quoi que ce soit.

### Hors du plan

| Écarté | Raison |
| --- | --- |
| Lecteur OpenSeadragon et Annotorious | 278 Ko compressés, pour un plugin qui pèse aujourd'hui 76 Ko non compressé. À reconsidérer si la sélection en deux temps ne suffit pas. |
| Planches visuelles | Obsidian Canvas accepte déjà les notes de fragments. |
| Graphe d'arguments, relations typées | Les liens et propriétés suffisent tant qu'aucun usage ne montre leur limite. |
| Recherche par similarité, assistant IA | Déjà bien couverts ailleurs, sans lien avec la promesse. |
| RDF, RO-Crate, collaboration, serveur | Aucun demandeur identifié. |
| Intégrations avec d'autres logiciels | Le format ouvert du fragment sert de point d'échange. |

## 6. Décisions à prendre

1. **Licence** : MIT ou Apache 2.0. MIT est recommandé, car c'est l'usage dominant des plugins comparés ici et ce qu'annonce déjà le README.
2. **Nouvel identifiant** : `iiif-research-companion` est proposé. Sa disponibilité reste à vérifier.
3. **Copie locale des détails** activée par défaut : recommandée, sous réserve des conditions de réutilisation de chaque institution.

## Sources externes

- Obsidian : [manifeste de plugin](https://docs.obsidian.md/Reference/Manifest), [consignes](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines), [soumission](https://docs.obsidian.md/plugins/releasing/submit-plugin), [annonce de mai 2026](https://obsidian.md/blog/future-of-plugins/)
- BnF : [quotas des API Gallica](https://api.bnf.fr/fr/conditions-dutilisation-et-quotas-des-api-gallica), [accès IIIF](https://api.bnf.fr/fr/acceder-aux-images-et-aux-manifestes-iiif-de-gallica)
