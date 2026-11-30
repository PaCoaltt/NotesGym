# NotesGym — Self-hosted

## Mise à jour sur le Raspberry Pi 5 (installation existante)

L'installation de production documentée dans le runbook utilise `/mnt/cloud/notesgym`, le port hôte `8087` et une image Docker construite localement. **Vérifier la configuration réellement déployée avant de lancer les commandes** : le `docker-compose.yml` du dépôt utilise actuellement un volume Docker nommé `notesgym-data` et publie le port `8080`, ce qui peut différer de la configuration locale du Pi.

### Mise à jour courante (authentification v2 déjà migrée)

```bash
cd /mnt/cloud/notesgym

# Contrôler le dépôt, les éventuelles modifications locales et les volumes effectifs
sudo git status --short
sudo docker compose config --services
sudo docker compose ps
sudo docker inspect "$(sudo docker compose ps -q notesgym)" --format '{{json .Mounts}}'

# Avant la mise à jour : sauvegarder l'intégralité des données persistantes,
# notamment auth.sqlite, ses fichiers WAL/SHM et les fichiers JSON.
# Arrêter le service pendant la sauvegarde pour préserver la cohérence SQLite.
sudo docker compose stop notesgym
# Effectuer et vérifier la sauvegarde du volume/montage effectivement identifié,
# puis seulement continuer.

# Récupérer le code et reconstruire l'image locale
sudo git pull --ff-only
sudo docker compose up -d --build

# Vérifier le fonctionnement
sudo docker compose ps
sudo docker compose logs --tail=100 notesgym
```

Après le redémarrage, tester `https://notesgym.lupachat.ch` : connexion, notes, moyennes, simulations et paramètres du compte. Ne **jamais** exécuter `docker compose down -v`, `docker volume prune` ou supprimer/remplacer le dossier de données. Ne pas changer le nom du projet Compose, les volumes, la configuration locale du port `8087` ou les variables SMTP lors d'une simple mise à jour. En cas de modifications locales, résoudre le résultat de `git status` avant `git pull` ; ne pas écraser les fichiers locaux de production.

**Première migration vers l'authentification v2 :** ces commandes de mise à jour courante ne suffisent **pas**. Si les données historiques n'ont pas été migrées (ou si `NOTESGYM_USERS` est encore utilisée), ne pas démarrer directement la nouvelle image. Suivre [le guide de migration, de sauvegarde et de retour arrière](docs/auth-v2-deployment.md) et tester la migration sur une copie distincte. Le démarrage v2 refuse les données non migrées.

---

Application React/Vite et Node.js pour les notes scolaires, statistiques, projections, exports CSV/PDF et simulations. Données locales dans un volume Docker ; aucun service d’authentification externe.

## Authentification v2

Inscription autonome, vérification par email, connexion par cookie, récupération de mot de passe et paramètres du compte. SQLite conserve comptes, sessions révocables et empreintes des jetons. Les notes et plans restent dans leurs JSON. Les UUID historiques et mots de passe scrypt sont conservés. Les comptes nouveaux ne peuvent accéder aux données protégées avant confirmation.

**Installation existante : ne démarrez pas la nouvelle image avant d’avoir préparé et répété la migration hors ligne sur une copie.** Le démarrage refuse les anciennes données non migrées et l’ancienne variable NOTESGYM_USERS. Aucune migration historique automatique.

- [Audit, architecture et risques](docs/auth-v2-audit.md)
- [Configuration, migration, tests, déploiement et retour arrière](docs/auth-v2-deployment.md)

## Nouvelle installation uniquement

1. Copier `.env.example` vers `.env` et définir l’origine publique exacte et SMTP.
2. Démarrer : `docker compose up -d --build`.
3. Ouvrir `/register`, créer le compte et confirmer l’email reçu.

Le volume `notesgym-data` reste déclaré dans Compose. Son nom effectif peut être préfixé par le nom du projet Compose. Ne jamais le supprimer ni changer le projet ou le montage pendant une mise à jour.

## Développement

Node 24 LTS. Le serveur ne charge pas `.env` automatiquement ; utiliser `node --env-file=.env server.js` ou exporter les variables.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm run build
pnpm test
pnpm start
```

Lancer Vite avec `pnpm dev` pour le frontend. Les paramètres de compte sont accessibles depuis le menu du dashboard, ou directement sur `/account`.

Le bouton **Mon compte** du menu **Options** (bouton **Plus…** sur mobile) ouvre la gestion du compte, où se trouve **Se déconnecter**. Voir les [vérifications de déconnexion et d’installation pnpm figée](docs/auth-v2-logout-pnpm.md).

## Données et sauvegardes

Le volume contient `auth.sqlite` (et éventuellement WAL/SHM), `notes.json`, `simulation-settings.json`, les fichiers historiques `users.json` et les sauvegardes de migration. Ne jamais modifier les propriétaires de notes à la main. Les adresses historiques restent réservées à leur UUID, même après changement d’email.

Sauvegarder **tout le volume, application arrêtée**, et conserver l’ancienne image ainsi que sa configuration de manière sécurisée. Le guide décrit une restauration vers un volume distinct pour vérifier le retour arrière sans écraser les données courantes.
