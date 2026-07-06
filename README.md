# 🎫 Bot de tickets anonymes — PBHB

Guide pas à pas pour installer et héberger ton bot, même sans expérience technique.
Compte environ 30-45 minutes pour tout mettre en place la première fois.

---

## Ce que fait le bot

- Un membre peut ouvrir un ticket **anonyme** (ex : pour signaler du harcèlement,
  des violences, ou toute situation sensible).
- Un salon de ticket est créé automatiquement, visible **uniquement par le
  staff**. La personne n'y a pas accès directement : elle échange avec le bot
  en **message privé**, et chaque message est relayé dans le salon sous le nom
  **"Signalement anonyme"** — son vrai pseudo Discord n'apparaît jamais.
- Le staff répond **normalement** dans le salon. Le bot relaie automatiquement
  la réponse en MP à la personne, sous le nom générique **"L'équipe du club"**
  — elle ne sait jamais qui lui répond. De son point de vue, elle est
  totalement anonyme du début à la fin.
- **En cas de situation grave**, un salon séparé et restreint
  (`IDENTITY_LOG_CHANNEL_ID`) reçoit **automatiquement**, à l'ouverture de
  chaque ticket, un message indiquant qui l'a ouvert. Ce salon n'est visible
  que par les personnes à qui tu donnes accès (toi, Romain...) — le staff qui
  traite les tickets au quotidien n'y a pas accès et ne voit jamais cette
  information.
- Une **note interne** du staff (jamais transmise à la personne) s'écrit en
  préfixant le message par `!`.

---

## Étape 1 — Créer l'application du bot sur Discord

1. Va sur https://discord.com/developers/applications
2. Clique sur **New Application**, donne-lui un nom (ex : `PBHB Ticket Bot`), accepte les conditions, clique **Create**.
3. Dans le menu de gauche, va dans **Bot**.
4. Clique sur **Reset Token**, puis **Copy**. C'est ton `DISCORD_TOKEN`.
   ⚠️ Ne partage ce token à personne, il donne un contrôle total sur le bot.
5. Toujours dans **Bot**, descends jusqu'à **Privileged Gateway Intents** et active :
   - **Message Content Intent**
   - **Server Members Intent** (pas obligatoire mais utile)
6. Sauvegarde.

## Étape 2 — Inviter le bot sur ton serveur

1. Dans le menu de gauche, va dans **OAuth2** > **URL Generator**.
2. Coche **bot** et **applications.commands**.
3. Dans les permissions qui apparaissent en dessous, coche :
   - Manage Channels
   - Manage Webhooks
   - View Channels
   - Send Messages
   - Read Message History
   - Embed Links
   - Manage Roles *(pas indispensable, mais évite des soucis de permissions)*
4. Copie l'URL générée en bas de page, colle-la dans ton navigateur, choisis ton serveur PBHB et clique **Autoriser**.

## Étape 3 — Préparer les salons et rôles

1. Active le **Mode développeur** dans Discord : `Réglages utilisateur > Avancés > Mode développeur`.
2. Crée un rôle **Staff** (ou utilise un rôle existant) : `Réglages du serveur > Rôles`. Clic droit dessus > `Copier l'identifiant du rôle` → c'est ton `STAFF_ROLE_ID`.
3. *(Optionnel)* Crée une catégorie **Tickets** où seront rangés les salons créés. Clic droit > `Copier l'identifiant` → `TICKET_CATEGORY_ID`.
4. **Salon d'identification (fortement recommandé)** :
   - Crée un salon texte privé, par exemple `#identification-tickets`.
   - Dans les permissions de ce salon, retire l'accès à `@everyone` et au rôle Staff général, et n'ajoute que les personnes de confiance (toi, Romain...).
   - Clic droit sur ce salon > `Copier l'identifiant` → c'est ton `IDENTITY_LOG_CHANNEL_ID`.
5. Récupère aussi l'**ID du serveur** : clic droit sur le nom du serveur > `Copier l'identifiant du serveur` → `GUILD_ID`.

## Étape 4 — Installer Node.js sur ton ordinateur

1. Va sur https://nodejs.org et télécharge la version **LTS**.
2. Installe-la (Suivant, Suivant, Terminer — installation classique).

## Étape 5 — Configurer le bot

1. Télécharge le dossier `anonymous-ticket-bot` que je t'ai fourni.
2. Ouvre le fichier `.env.example`, et fais une copie que tu renommes en `.env`
   *(sur Windows : fais un clic droit > renommer, attention à bien garder le point au début)*
3. Ouvre `.env` avec le Bloc-notes et remplis :
   ```
   DISCORD_TOKEN=colle_ton_token_ici
   GUILD_ID=colle_l_id_du_serveur_ici
   STAFF_ROLE_ID=colle_l_id_du_role_staff_ici
   TICKET_CATEGORY_ID=colle_l_id_de_la_categorie_ici (ou laisse vide)
   IDENTITY_LOG_CHANNEL_ID=colle_l_id_du_salon_identification_ici (ou laisse vide)
   ```
4. Enregistre.

## Étape 6 — Tester en local

1. Ouvre un terminal dans le dossier du bot :
   - Windows : ouvre le dossier dans l'explorateur, tape `cmd` dans la barre d'adresse et appuie sur Entrée.
   - Mac : clic droit dans le dossier (avec la touche Option) > "Ouvrir le terminal ici".
2. Tape :
   ```
   npm install
   ```
   *(ça installe les dépendances, attends que ça finisse)*
3. Puis :
   ```
   npm start
   ```
4. Si tout va bien, tu verras `✅ Connecté en tant que ...` dans le terminal.

## Étape 7 — Publier le panneau de ticket

1. Va dans le salon Discord où tu veux que le bouton apparaisse.
2. Tape la commande `/panel` et valide.
3. Le bot poste l'embed avec le bouton **🎫 Ouvrir un ticket anonyme**.

C'est prêt ! Teste toi-même en cliquant sur le bouton depuis un autre compte si possible, et vérifie que le message d'identification apparaît bien dans `#identification-tickets`.

---

## Étape 8 — Héberger le bot 24h/24 (gratuit, sans garder ton PC allumé)

Tant que tu gardes le terminal ouvert sur ton PC, le bot fonctionne. Pour qu'il tourne
en continu même PC éteint, la solution la plus simple est **Railway** (gratuit pour ce genre d'usage).

1. Va sur https://railway.app et crée un compte (tu peux te connecter avec GitHub).
2. Crée un compte GitHub si tu n'en as pas (https://github.com), c'est gratuit.
3. Sur GitHub, crée un nouveau dépôt (repository) **privé**, nomme-le `pbhb-ticket-bot`.
4. Mets-y le contenu du dossier `anonymous-ticket-bot`
   *(le plus simple : sur la page du dépôt GitHub, bouton "Add file" > "Upload files", glisse tous les fichiers SAUF `.env` et `node_modules`)*
5. Retourne sur Railway > **New Project** > **Deploy from GitHub repo** > sélectionne `pbhb-ticket-bot`.
6. Dans les paramètres du projet Railway, va dans l'onglet **Variables** et ajoute-y le contenu de ton `.env` (une variable par ligne).
7. Railway va automatiquement installer et démarrer le bot. Regarde l'onglet **Deployments** pour voir les logs et confirmer `✅ Connecté en tant que ...`.

Ton bot tourne maintenant 24h/24 sans que tu aies besoin de garder ton ordinateur allumé.

---

## Sécurité et bonnes pratiques

- Le fichier `data/tickets.json` (stocké sur le serveur où tourne le bot,
  jamais visible sur Discord) fait le lien technique entre chaque salon et
  la personne concernée. Traite-le comme une donnée sensible.
- Limite l'accès au salon `#identification-tickets` au strict nécessaire.
  Plus il y a de monde qui peut y accéder, moins la protection a de sens.
- Pense à informer les licenciés (par une communication claire) que ce
  dispositif existe, à quoi il sert, et que l'anonymat est garanti sauf
  situation grave nécessitant une identification — la transparence sur cette
  limite fait partie de la confiance que tu construis avec eux.

## Besoin d'aide ?

Si une étape bloque (message d'erreur, bouton qui ne marche pas, etc.), montre-moi
le message d'erreur exact et je t'aide à le résoudre.
