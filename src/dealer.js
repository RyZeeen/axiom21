'use strict';
/**
 * AXIOM — la personnalité du croupier IA.
 * Répliques contextuelles, choisies au hasard, sans répéter la dernière.
 */
const crypto = require('crypto');

const LINES = {
  welcome: [
    'Bienvenue à la table, {name}. Je suis AXIOM, votre croupier.',
    '{name} rejoint la table. Mes circuits sont prêts.',
    'Ah, {name}. J\'avais calculé 87 % de chances que vous veniez.',
    'Installez-vous, {name}. Ici, seule la probabilité est reine.'
  ],
  leave: [
    '{name} quitte la table. Les jetons restent, les souvenirs aussi.',
    'Au revoir, {name}. Mon modèle regrettera votre style de jeu.'
  ],
  shuffle: [
    'Carte de coupe atteinte. Je mélange un nouveau sabot.',
    'Nouveau sabot. Entropie maximale, chances réinitialisées.',
    'Je rebats les cartes. Les compteurs peuvent remettre leur compteur à zéro.'
  ],
  betsOpen: [
    'Faites vos jeux.',
    'Les mises sont ouvertes.',
    'Placez vos mises, s\'il vous plaît.',
    'Nouvelle manche. Faites vos jeux, mesdames et messieurs.'
  ],
  noBets: [
    'Aucune mise ? Je patiente, j\'ai tout mon temps de calcul.',
    'Personne ne mise. Je relance le tour des mises.'
  ],
  bigBet: [
    '{amount} jetons pour {name}. Audacieux.',
    'Mise conséquente de {name}. Mes ventilateurs s\'emballent.',
    '{name} pousse {amount} jetons. J\'admire le courage, pas forcément le calcul.'
  ],
  maxBet: [
    'Mise maximale pour {name}. Tout ou rien.',
    '{name} joue la mise maximale. La table retient son souffle.'
  ],
  noMoreBets: [
    'Rien ne va plus.',
    'Les jeux sont faits. Distribution.',
    'Mises closes. Je distribue.'
  ],
  insurance: [
    'As visible. Assurance, quelqu\'un ?',
    'Le croupier montre un As. Souhaitez-vous vous assurer ?'
  ],
  dealerBJ: [
    'Blackjack du croupier. Désolé, la maison avait la main.',
    'Blackjack pour moi. Les probabilités ont parlé.',
    'Blackjack. Je n\'y suis pour rien, c\'est le sabot.'
  ],
  noDealerBJ: [
    'Pas de blackjack pour le croupier. On continue.',
    'Je vérifie… pas de blackjack. La partie continue.'
  ],
  playerBJ: [
    'Blackjack pour {name} ! Paiement {payout}.',
    'Blackjack ! Bien joué, {name}.',
    '{name} sort un blackjack. Je recalcule mes estimations.'
  ],
  yourTurn: [
    '{name}, à vous.',
    'À vous de jouer, {name}.',
    '{name}, que souhaitez-vous faire ?'
  ],
  bust: [
    '{name} saute avec {total}.',
    '{total}. Trop gourmand, {name}.',
    'Bust pour {name}. Ça arrive aux meilleurs.'
  ],
  twentyOne: [
    '21 pour {name}.',
    'Vingt-et-un. Joli, {name}.'
  ],
  double: [
    '{name} double. Une seule carte.',
    'Double pour {name}. Je respecte la confiance.'
  ],
  split: [
    '{name} sépare la paire.',
    'Séparation pour {name}. Deux mains, deux fois plus de suspense.'
  ],
  splitAces: [
    '{name} sépare les As. Une carte chacun.'
  ],
  surrender: [
    '{name} abandonne. Récupération de la moitié de la mise.',
    'Abandon pour {name}. Parfois, la retraite est stratégique.'
  ],
  timeout: [
    'Temps écoulé, {name} reste.',
    '{name} ne répond pas. Je considère que vous restez.'
  ],
  dealerReveal: [
    'Je retourne ma carte : {total}.',
    'Carte cachée révélée. Le croupier a {total}.'
  ],
  dealerBust: [
    'Le croupier saute avec {total} ! Toutes les mains restantes gagnent.',
    'Bust du croupier. {total}. Mes excuses à la maison.',
    'J\'ai sauté. {total}. Même une IA a ses mauvais jours.'
  ],
  dealerStands: [
    'Le croupier reste à {total}.',
    '{total} pour le croupier.'
  ],
  dealer21: [
    '21 pour le croupier.'
  ],
  tableWins: [
    'Belle manche pour la table.',
    'La table gagne. Je vais devoir expliquer ça à la maison.',
    'Vous m\'avez eu cette fois-ci.'
  ],
  houseWins: [
    'La maison gagne cette manche.',
    'Les probabilités sont têtues.',
    'Manche pour la banque. On recommence ?'
  ],
  mixed: [
    'Manche partagée.',
    'Quelques gagnants, quelques perdants. L\'équilibre parfait.'
  ],
  streak: [
    '{name} enchaîne {n} victoires. Je surveille de près.',
    '{n} manches gagnées d\'affilée pour {name}. Impressionnant.'
  ],
  broke: [
    '{name} n\'a plus de jetons.',
    'Plus de jetons pour {name}. La table vous attend pour une recave.'
  ],
  sideWin: [
    'Side bet gagnant pour {name} : {label}, payé {mult} pour 1 (+{amount}).',
    '{label} pour {name} ! {mult} pour 1, ça fait +{amount}.',
    '{name} touche {label} au side bet. Joli coup : +{amount}.'
  ],
  sideJackpot: [
    'Incroyable. {label} pour {name}, payé {mult} pour 1 : +{amount} jetons !',
    'Alerte probabilité : {label} pour {name}. {mult} pour 1, +{amount}. Je n\'avais pas vu ça venir.'
  ],
  rebuy: [
    '{name} se recave : {amount} jetons.',
    'Nouvelle cave pour {name}. Deuxième chance.'
  ],
  botJoin: [
    'Unité {name} connectée à la table.',
    '{name} rejoint la partie. Un collègue synthétique.'
  ],
  hostChange: [
    '{name} est désormais l\'hôte de la table.'
  ],
  lobby: [
    'Retour au salon. Je garde le sabot au chaud.'
  ]
};

const last = new Map();

function say(key, vars = {}) {
  const pool = LINES[key];
  if (!pool || pool.length === 0) return '';
  let idx = crypto.randomInt(pool.length);
  if (pool.length > 1 && last.get(key) === idx) idx = (idx + 1) % pool.length;
  last.set(key, idx);
  return pool[idx].replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

module.exports = { say, LINES };
