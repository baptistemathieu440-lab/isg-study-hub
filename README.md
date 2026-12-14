# ISG Study Hub

Espace de travail universitaire personnel : centralise tes cours ISG, les classe automatiquement avec Claude, et t'aide à réviser (assistant IA avec citations, fiches, QCM, examens blancs).

**Stack** : Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth, Storage, pgvector) · Anthropic Claude · Google Drive API (OAuth, scope `drive.file` + Google Picker).

---

## Fonctionnalités

- **Tableau de bord** : statistiques, imports récents, documents consultés récemment, accès rapide aux matières, activité, import rapide, recherche globale (⌘K).
- **Matières** : création, renommage, suppression, couleur et icône, description, chapitres et sous-catégories, 4 catégories fixes (Cours, Exercices, Études de cas, Examens).
- **Import** : PDF, DOCX, PPTX, XLSX, TXT, images et scans. Glisser-déposer partout, multi-fichiers, barre de progression. Détection des doublons par empreinte SHA-256 : rien n'est jamais remplacé en silence, une nouvelle version peut être conservée.
- **Classement IA** : Claude propose matière, catégorie, titre, chapitre, thème, date et description. Sous le seuil de confiance (réglable), le document passe en « À vérifier » et c'est toi qui confirmes. La correction manuelle est toujours possible.
- **Lecteur intégré** : PDF (pages, zoom, recherche, plein écran, téléchargement), aperçu Word, diapositives PowerPoint, tableurs, images ; bouton « Interroger Claude sur ce document ».
- **Google Drive** : connexion OAuth, sélection via Google Picker, import d'une **copie indépendante**. L'original n'est jamais modifié ni supprimé. Les fichiers déjà importés sont signalés.
- **Assistant IA** : chat en streaming sur tous les documents, une matière ou un document. RAG (extraction, découpage, embeddings, recherche hybride sémantique + plein texte) avec citations `[S1]` vers document / matière / chapitre / page. Les connaissances générales sont clairement séparées du contenu de tes cours.
- **Révisions** : fiches (synthèse, définitions, formules, plan, cas pratique…), QCM et examens blancs paramétrables, correction immédiate ou différée, score, historique, progression par matière, notions difficiles, favoris.
- **Recherche** : plein texte insensible aux accents dans le contenu, plus une recherche sémantique.
- **Interface** : style épuré inspiré d'Apple, clair/sombre, responsive (ordinateur, iPad, mobile), installable en PWA.

## Sécurité

- Row Level Security sur **toutes** les tables : chaque utilisateur ne voit que ses données. Bucket Storage privé, rangé par dossier `{user_id}/`.
- Les clés `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_SECRET` et `TOKEN_ENCRYPTION_KEY` restent **exclusivement côté serveur** (aucun préfixe `NEXT_PUBLIC_`).
- Le jeton de rafraîchissement Google est chiffré en AES-256-GCM en base, et révoqué à la déconnexion.
- Scope Google minimal : `drive.file` (accès uniquement aux fichiers que tu choisis dans le Picker).
- Si une intégration n'est pas configurée, l'application l'indique clairement (Paramètres) au lieu de simuler un fonctionnement.

---

## 1. Installation locale

Prérequis : Node.js ≥ 20.9 et npm.

```bash
git clone https://github.com/baptistemathieu440-lab/isg-study-hub.git
cd isg-study-hub
npm install          # copie aussi le worker PDF dans public/
cp .env.example .env.local
# remplis .env.local (voir sections suivantes)
npm run dev          # http://localhost:3000
```

Commandes utiles :

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build && npm start` | build et serveur de production |
| `npm test` | tests unitaires (Vitest) |
| `npm run typecheck` | vérification TypeScript |
| `npm run lint` | ESLint |

## 2. Supabase

Le projet Supabase `isg-study-hub` (région Paris) existe déjà et le schéma y est appliqué. Pour un nouveau projet, exécute dans l'ordre les fichiers de `supabase/migrations/` (SQL Editor ou `supabase db push`).

1. **Clés** : Project Settings → API Keys.
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = clé *publishable* (`sb_publishable_…`)
   - `SUPABASE_SERVICE_ROLE_KEY` = clé *secret* (`sb_secret_…`) ou l'ancienne `service_role`. **Indispensable** : le traitement des documents (extraction, classement, indexation) tourne côté serveur avec cette clé.
2. **URLs d'authentification** : Authentication → URL Configuration.
   - *Site URL* : l'URL de l'application (`http://localhost:3000` en local, puis l'URL de production).
   - *Redirect URLs* : ajoute `http://localhost:3000/auth/callback` et `https://TON-DOMAINE/auth/callback`.
3. **Création de compte** : crée ton compte depuis l'écran « Créer un compte ». Si tu ne veux personne d'autre, désactive ensuite Authentication → Sign In / Providers → *Allow new users to sign up*.
4. Vérification RLS optionnelle : `supabase/tests/rls_check.sql` (s'exécute dans une transaction annulée).

## 3. Anthropic Claude

1. Crée une clé sur [console.anthropic.com](https://console.anthropic.com) → API Keys (avec des crédits sur le compte).
2. Renseigne `ANTHROPIC_API_KEY` dans `.env.local` (et dans l'hébergeur en production).
3. Modèle par défaut : `claude-opus-5-5` (modifiable via `ANTHROPIC_MODEL`).

Notes :
- Les **fallbacks serveur** d'Anthropic sont activés pour le chat et les fiches (`fallbacks: "default"`) : si une requête est refusée par un filtre de sécurité, l'API bascule automatiquement sur un modèle de repli. Pour les désactiver, retire `fallbacks` et le beta `server-side-fallback-2026-07-01` dans `src/app/api/chat/route.ts` et `src/app/api/generate/sheet/route.ts`.
- Les scans et images sont lus (OCR) par Claude. Sans clé, l'extraction de texte des PDF/DOCX/PPTX/XLSX fonctionne quand même, mais pas le classement IA, l'OCR ni l'assistant.

## 4. Google Drive

Tout se fait sur [console.cloud.google.com](https://console.cloud.google.com).

1. **Projet** : crée un projet (ex. « ISG Study Hub »). Note son **numéro de projet** (Tableau de bord → Informations sur le projet) : c'est `NEXT_PUBLIC_GOOGLE_APP_ID`.
2. **API** : API et services → Bibliothèque, active **Google Drive API** et **Google Picker API**.
3. **Écran de consentement OAuth** (Google Auth Platform) :
   - Type d'utilisateur : *Externe*.
   - Nom de l'app, e-mail d'assistance.
   - Accès aux données : ajoute les scopes `openid`, `.../auth/userinfo.email` et `https://www.googleapis.com/auth/drive.file`. Aucun scope « restreint » n'est demandé.
   - Audience : laisse en mode *Test* et ajoute ton adresse Gmail comme **utilisateur test**.
4. **Identifiants OAuth** : Clients → Créer un client → *Application Web*.
   - Origines JavaScript autorisées : `http://localhost:3000` et `https://TON-DOMAINE`.
   - URI de redirection autorisés : `http://localhost:3000/api/drive/callback` et `https://TON-DOMAINE/api/drive/callback`.
   - Copie l'ID client dans `GOOGLE_CLIENT_ID` et le secret dans `GOOGLE_CLIENT_SECRET`.
5. **Clé API** (pour le Picker) : Identifiants → Créer → Clé API. Restreins-la :
   - Restriction d'application : *Sites web*, ajoute `http://localhost:3000/*` et `https://TON-DOMAINE/*`.
   - Restriction d'API : *Google Picker API* uniquement.
   - Copie-la dans `NEXT_PUBLIC_GOOGLE_API_KEY` (elle est publique par nature, d'où les restrictions).
6. **Chiffrement** : génère `TOKEN_ENCRYPTION_KEY` avec `openssl rand -base64 48`. Ne la change plus ensuite, sinon il faudra reconnecter Drive.
7. Vérifie `APP_URL` (doit correspondre exactement au domaine des URI de redirection).

Dans l'application : **Google Drive → Connecter**, puis « Choisir des fichiers ». Les Google Docs/Slides/Sheets sont exportés en DOCX/PPTX/XLSX ; les fichiers Drive ne sont jamais modifiés.

## 5. Déploiement

L'application a besoin d'un **serveur Node persistant** : le traitement des documents tourne en arrière-plan après la réponse HTTP, et le modèle d'embeddings local (~120 Mo, téléchargé depuis Hugging Face au premier usage) est gardé en mémoire. Les imports interrompus sont repris automatiquement au redémarrage.

Recommandé : **Render** (Web Service, plan avec au moins 1 Go de RAM).

- Build : `npm install && npm run build`
- Start : `npm start`
- Variables d'environnement : toutes celles de `.env.example`, avec `APP_URL=https://TON-SERVICE.onrender.com`.
- Mets ensuite à jour la *Site URL* / *Redirect URLs* Supabase et les URI Google avec ce domaine.

Les plateformes 100 % serverless (Vercel, Netlify Functions) fonctionnent pour l'interface, mais les traitements longs et les embeddings locaux y sont limités par la durée des fonctions : à éviter pour un usage réel.

## 6. Fonctionnement interne

1. Le navigateur envoie le fichier directement dans le bucket privé (`documents/{user_id}/…`), puis enregistre le document (`POST /api/documents`), après vérification des doublons.
2. Le serveur traite en arrière-plan : extraction du texte par page (unpdf, mammoth, JSZip, exceljs, OCR Claude pour scans/images) → classement Claude (sortie structurée) → découpage → embeddings e5 (384 dimensions) → index pgvector + plein texte français.
3. L'assistant récupère le texte complet du document quand il tient dans le contexte, sinon les passages les plus pertinents (recherche hybride 70 % sémantique / 30 % lexicale), et cite ses sources.

Si le modèle d'embeddings ne peut pas être téléchargé, l'application reste fonctionnelle avec la recherche plein texte.

## Structure

```
src/app/(app)/        pages connectées (tableau de bord, matières, documents, assistant, révisions, drive, paramètres, recherche)
src/app/api/          routes serveur (documents, chat, génération, recherche, drive)
src/lib/ai/           Claude : classement, RAG, prompts
src/lib/ingest/       extraction, découpage, embeddings, pipeline
src/lib/google/       OAuth Drive, chiffrement, import
supabase/migrations/  schéma SQL, RLS, fonctions de recherche
tests/                tests Vitest
```
