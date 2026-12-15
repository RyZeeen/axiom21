# ♠ AXIOM 21 — Casino multijoueur avec croupier IA

Casino en temps réel pour jouer entre amis : **Blackjack, Poker Texas Hold'em, Roulette européenne et Baccara**. On choisit le jeu, on crée une table, on partage un code à 5 caractères, et **AXIOM**, le croupier IA, distribue, commente et applique les règles.

![stack](https://img.shields.io/badge/Node-%E2%89%A518-3c873a) ![socket.io](https://img.shields.io/badge/Socket.IO-4-black)

## Les jeux

| Jeu | Points forts |
|---|---|
| **Blackjack** | Doubler, séparer, abandon, assurance, side bets Paires parfaites et 21+3, conseil de stratégie de base |
| **Poker Texas Hold'em No-Limit** | 2 à 10 joueurs, blindes (option montée des blindes), relance minimale, tapis incomplets, pots secondaires, abattage automatique, conseil AXIOM (équité calculée en direct) |
| **Roulette européenne** | Roue animée, toutes les mises du tapis (plein, cheval, transversale, trio, carré, premiers quatre, sixain, douzaine, colonne, chances simples), annuler / rejouer / doubler, option « la partage », numéros chauds |
| **Baccara (Punto Banco)** | Règle de la 3ᵉ carte automatique, Banque à 0,95:1, Égalité 8:1, Paires 11:1, tableau des coups |

**Croupier insolent (option 18+)** : l'hôte peut cocher « Croupier insolent » dans le salon. AXIOM passe alors en mode chambrage grossier (185 répliques dans `src/roast.js`) : il se moque des mises, des bust et des bluffs, jamais de qui sont les joueurs. Désactivé par défaut. Un second niveau, **« Sans filtre »**, ajoute 110 répliques encore plus crues (`src/roast-hard.js`), commente régulièrement les actions (tirer, rester, checker, suivre, se coucher) et lance des piques après 20 à 35 s de silence. Le croupier sait aussi se taire : les annonces de routine ne sortent pas à chaque tour, chaque phrase reste affichée le temps d’être lue (2,4 à 4,8 s), puis la bulle disparaît pour une vraie pause de 2,5 à 5 s. Les répliques importantes (blackjack, bust, gains) sont prioritaires, les piques sont abandonnées s’il est déjà en train de parler (tout reste dans l’onglet « Croupier »).

**Tables en cours** : l'accueil liste en direct les tables publiques (jeu, hôte, joueurs/bots, phase, mises) avec un bouton **Rejoindre** — plus besoin du code. L'hôte peut cocher « Table privée » pour la cacher.

**Poker — % façon Winamax** : à tapis et suivi, chaque joueur en lice affiche son pourcentage de victoire (calcul exact au flop et au turn), recalculé à chaque carte. Le **Conseil AXIOM** (touche `H`) reste affiché et se met à jour en direct : équité recalculée à chaque carte ou joueur couché, conseil adapté à chaque mise, flèche ▲▼ selon l'évolution.

**Poker — cacher ses cartes** : bouton « 🙈 Cacher mes cartes » (ou touche `V`, ou clic sur ses cartes) pour les retourner face cachée sur son propre écran, pratique si quelqu'un regarde par-dessus l'épaule.

**Pas de recave déguisée** : chaque table retient le solde de ceux qui partent (par navigateur). Revenir redonne exactement ce qu'on avait — 0 si on était ruiné, et si on part en pleine main on récupère sa place. Un deuxième onglet du même navigateur est refusé.

Toutes les tables partagent : codes d'invitation, bots IA, chat, classement au bénéfice réel (recaves déduites), reconnexion automatique, mobile.

## Fonctionnalités (blackjack)

- **Tables privées avec code** (`K7PQ2`) et lien d'invitation `?room=CODE`, jusqu'à 10 places + spectateurs ; la table se réorganise selon le nombre de joueurs présents
- **Croupier IA AXIOM** : avatar animé, répliques contextuelles (blackjack, bust, séries, grosses mises…), voix de synthèse optionnelle
- **Side bets** (paris annexes) activables par l'hôte : **Paires parfaites** (jusqu'à 25:1) et **21+3** (jusqu'à 100:1)
- **Classement au bénéfice réel** : jetons − (cave + recaves), pour qu'une recave ne fasse pas grimper au classement
- **Bots IA** qui jouent la stratégie de base pour remplir la table (et tentent parfois un side bet)
- **Conseil AXIOM** : bouton (ou mode auto) qui donne l'action optimale et l'explique
- Règles complètes : doubler, séparer (jusqu'à 4 mains, As séparés = 1 carte), abandon tardif, assurance, vérification du blackjack du croupier, S17/H17, 3:2 ou 6:5
- **Paramètres de table** réglables par l'hôte : nombre de jeux, mises min/max, cave, chronos, places, recave, vitesse, comptage Hi-Lo visible (mode entraînement)
- Cartes **dessinées en SVG** (figures originales art déco) + 4 dos au choix : Royal, Néon, Cyber, Obsidienne
- Animations de distribution / retournement / ramassage, jetons empilés, confettis, sons synthétisés (aucun fichier audio)
- Chat, classement, historique du croupier, raccourcis clavier, **reconnexion automatique** (F5 = on retrouve sa place)
- Responsive : disposition dédiée en mode portrait sur mobile

## Démarrage rapide

```bash
npm install
npm start
# ➜ http://localhost:3000
```

Le serveur affiche aussi l'adresse **réseau local** (ex. `http://192.168.1.20:3000`) : vos amis sur le même Wi-Fi l'ouvrent et rejoignent avec le code.

## Mettre en ligne

Le serveur garde l'état des tables **en mémoire** et pousse les mises à jour en WebSocket : il lui faut **un processus Node qui reste allumé** (une seule instance).

### Option 1 — Render (gratuit, le plus simple)
1. Poussez le dossier sur un dépôt GitHub.
2. Sur [render.com](https://render.com) : **New → Blueprint**, choisissez le dépôt (le fichier `render.yaml` est détecté).
3. C'est en ligne sur `https://axiom21-xxxx.onrender.com`.

> Le plan gratuit s'endort après 15 min sans trafic ; le premier chargement prend alors ~30 s.

### Option 2 — Railway
**New Project → Deploy from GitHub repo**. Railway détecte `npm start` et fournit `PORT` automatiquement.

### Option 3 — Fly.io (Docker, région Paris)
```bash
fly launch --copy-config --no-deploy
fly deploy
```

### Option 4 — Partage express depuis votre PC (sans hébergement)
```bash
npm start
npx cloudflared tunnel --url http://localhost:3000
```
Cloudflare vous donne une URL publique temporaire `https://….trycloudflare.com`.

### Et Vercel ?
Vercel propose désormais les WebSockets (bêta), mais les connexions sont coupées à la durée max d'une fonction et l'état n'est pas partagé entre instances : une table en mémoire ne tiendrait pas. Le bon montage est donc :

- **Serveur de jeu** sur Render / Railway / Fly (options ci-dessus)
- **Front sur Vercel** (facultatif) :
  1. Dans `public/config.js`, mettez `SERVER_URL: 'https://axiom21-xxxx.onrender.com'`
  2. Côté serveur, ajoutez la variable `ALLOWED_ORIGINS=https://votre-projet.vercel.app`
  3. Sur Vercel : nouveau projet → **Root Directory = `public`**, Framework Preset **Other**, aucune commande de build.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | Port HTTP |
| `ALLOWED_ORIGINS` | *(vide)* | Origines autorisées si le front est hébergé ailleurs (séparées par des virgules) |
| `MAX_ROOMS` | `500` | Nombre maximal de tables simultanées |

## Comment jouer

1. Entrez un pseudo, choisissez votre dos de cartes, **Créer une table**.
2. Partagez le code (clic sur le code en haut = lien copié). Ajoutez des bots si vous êtes peu.
3. L'hôte règle les paramètres et **lance la partie**.
4. Misez avec les jetons puis **Miser** (ou `Entrée`). Jouez vos mains avant la fin du chrono.

| Touche | Action |
|---|---|
| `1`…`6` | Ajouter un jeton |
| `Entrée` | Valider la mise (rejoue la dernière si vide) |
| `Retour arrière` | Effacer la mise |
| `H` / `S` / `D` / `P` / `R` | Tirer / Rester / Doubler / Séparer / Abandonner |
| `A` | Conseil AXIOM |
| `O` / `N` | Assurance oui / non |
| `C` | Ouvrir le chat |

## Side bets

Facultatifs, misés en même temps que la main (bouton **Main / Paires / 21+3**, touche `T`, ou clic sur les petits cercles de votre place). Ils sont résolus dès la donne initiale, même si le croupier a blackjack. Gain = mise × multiplicateur, plus la mise rendue.

| Paires parfaites (vos 2 premières cartes) | Paie |
|---|---|
| Paire parfaite (même rang, même enseigne) | 25:1 |
| Paire de couleur (même couleur, enseigne différente) | 12:1 |
| Paire mixte (une rouge, une noire) | 6:1 |

| 21+3 (vos 2 cartes + carte visible du croupier) | Paie |
|---|---|
| Brelan assorti | 100:1 |
| Quinte flush | 40:1 |
| Brelan | 30:1 |
| Suite (As haut ou bas, pas de K-A-2) | 10:1 |
| Couleur | 5:1 |

## Architecture

```
server.js            Express + Socket.IO : salles, sessions, limitation de débit
src/room.js          Moteur de partie (machine à états : lobby → mises → distribution → assurance → jeu → croupier → règlement)
src/base.js          Socle commun à toutes les tables (membres, hôte, bots, minuteries, recaves, état)
src/games/           blackjack.js · poker.js · roulette.js · baccarat.js  (un moteur par jeu)
public/js/pokereval.js     Évaluateur de mains 7 cartes + équité Monte-Carlo (serveur et navigateur)
public/js/roulette-rules.js Types de mises et paiements de la roulette (serveur et navigateur)
public/js/games/     Interfaces poker, roulette, baccara
src/rules.js         Cartes, totaux, sabot (mélange Fisher–Yates avec crypto.randomInt), comptage Hi-Lo
src/dealer.js        Personnalité et répliques d'AXIOM
src/sidebets.js      Évaluation et table de paiement des side bets
public/js/strategy.js  Stratégie de base, partagée par les bots (serveur) et le bouton Conseil (client)
public/js/cards.js   Rendu SVG des cartes et des dos
public/js/app.js     Client : rendu de la table, animations, dock d'actions, salon
public/js/sound.js   Sons WebAudio
```

**Sécurité / anti-triche**
- Le serveur est seul maître : le client n'envoie que des intentions (`hit`, `bet 50`…), tout est revalidé (tour, montants, solde, règles).
- La carte cachée du croupier n'est **jamais** envoyée avant d'être retournée ; les identifiants de cartes sont attribués au tirage pour ne rien laisser fuiter.
- Mélange par CSPRNG, carte de coupe à position aléatoire.
- Jetons de session aléatoires (192 bits) pour la reconnexion, noms et messages nettoyés, limitation de débit par socket, taille de message plafonnée.

## Tests

```bash
npm test
```
- `test/rules.test.js` : totaux, sabot, stratégie, évaluation des side bets, classement avec recaves, et 17 scénarios de manche avec sabot truqué (blackjack 3:2 / 6:5, assurance, séparation des 8 et des As, doubler, abandon, S17/H17, décimales…).
- `test/e2e.test.js` : vrai serveur, 2 joueurs Socket.IO + 2 bots sur plusieurs manches, avec side bets aléatoires ; vérifie la conservation des jetons et le bénéfice affiché à chaque manche, l'absence de fuite de la carte cachée, la reprise de session, l'exclusion et le transfert d'hôte.

Autres suites de tests :
- `test/pokereval.test.js` : toutes les combinaisons, départages, équité (AA ≈ 85 %, 72o ≈ 34 %).
- `test/poker.test.js` : paquet truqué (tête-à-tête, pots secondaires, pot partagé + jeton impair, tapis incomplet, confidentialité des cartes) + 60 mains de bots avec conservation des jetons.
- `test/roulette.test.js` : les 157 mises possibles du tapis ont toutes une espérance de 36/37, mises invalides rejetées, paiements, limites.
- `test/baccarat.test.js` : tableau de la 3ᵉ carte, paiements, et 200 000 coups simulés conformes aux fréquences théoriques (Banque 45,9 %, Joueur 44,6 %, Égalité 9,5 %).
- `test/games.e2e.test.js` : poker, roulette et baccara joués en réseau, avec vérification qu'aucune carte fermée ne fuit.

## Personnaliser

- Répliques du croupier : `src/dealer.js`
- Valeurs par défaut de la table : `DEFAULT_SETTINGS` dans `src/room.js`
- Couleurs et ambiance : variables CSS en tête de `public/css/style.css`
- Nouveaux dos de cartes : `BACKS` et `back()` dans `public/js/cards.js`
