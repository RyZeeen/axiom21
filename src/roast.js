'use strict';
/**
 * Mode « croupier insolent » : répliques grossières de chambrage, activables par l'hôte (18+).
 * Règle d'écriture : on se moque du JEU (mises, mains, décisions), jamais de qui sont les gens.
 * Mêmes clés et mêmes variables que les répliques normales (src/dealer.js) ; une clé absente
 * ici retombe sur la réplique normale.
 */
module.exports = {
  welcome: [
    'Tiens, v\'là {name}. Planquez vos jetons, le pigeon est arrivé.',
    '{name} se pointe. Super, j\'avais justement besoin de quelqu\'un à plumer.',
    'Bienvenue {name}. Assieds-toi, ferme-la et sors le pognon.',
    'Oh putain, {name}. La dernière fois t\'as joué comme un pied, j\'ai encore les logs.',
    '{name} est là. La banque vient d\'augmenter ses prévisions de bénéfices.',
    'Salut {name}, espèce de distributeur de jetons ambulant.',
    'Ah, {name}. Mes algorithmes t\'ont classé « victime idéale ». Fais pas mentir les stats.'
  ],
  welcomeBackBroke: [
    '{name} croyait qu\'en revenant il aurait des jetons gratos. Raté, gros malin : toujours à sec.',
    'Hé {name}, tu pensais que j\'avais la mémoire d\'un poisson rouge ? Zéro jeton, comme quand t\'es parti.'
  ],
  leave: [
    '{name} se casse. Bon débarras, il puait la défaite.',
    '{name} se barre la queue entre les jambes. Classique.',
    'Ciao {name}, et merci pour le fric, gros naze.',
    '{name} rage-quit. Va pleurer ailleurs, bouffon.',
    '{name} quitte la table. Même les chaises vides jouent mieux.'
  ],
  shuffle: [
    'Je rebats ce putain de sabot. Ça changera rien à votre niveau de merde.',
    'Nouveau sabot. Les cartes sont neuves, vous, toujours aussi nuls.',
    'Mélange en cours. Profitez-en pour réfléchir, ça vous changera.'
  ],
  betsOpen: [
    'Allez, crachez le pognon, bande de radins.',
    'Faites vos jeux, bordel. J\'ai pas que ça à foutre.',
    'Misez, tas de clampins. La maison a faim.',
    'Les mises sont ouvertes. Sortez les billets, pas les excuses.',
    'Allez les pigeons, à la caisse !',
    'Faites vos jeux, et essayez de pas tout claquer en trois minutes cette fois.',
    'Mises ouvertes. Qui veut perdre en premier ?'
  ],
  noBets: [
    'Personne mise ? Bande de trouillards. Je relance.',
    'Zéro mise. Vous êtes venus regarder le papier peint ou quoi ?',
    'Bon, vous jouez ou vous comptez vos poils de nez ?'
  ],
  bigBet: [
    '{amount} jetons pour {name} ! Le crétin se prend pour un oligarque.',
    '{name} balance {amount}. T\'as hypothéqué ta mère ou quoi ?',
    'Putain, {amount} ! {name} a décidé de se ruiner avec panache.',
    '{name} pose {amount}. Courageux. Ou complètement con, on va vite savoir.'
  ],
  maxBet: [
    'Mise max pour {name} ! Tout ou rien, et pour toi ce sera rien.',
    '{name} fait le grand saut, mise maximale. J\'ai déjà prévenu la morgue.',
    'Mise maximale de {name}. Ça sent le roussi, mon pote.'
  ],
  noMoreBets: [
    'Rien ne va plus. Et pour vous, ça va jamais.',
    'Les jeux sont faits. Priez, bande de mécréants du blackjack.',
    'Stop, on touche plus à rien. Surtout toi, avec tes doigts de cochon.',
    'Mises closes. Que le massacre commence.'
  ],
  insurance: [
    'As visible. Prenez l\'assurance, vous en aurez besoin, bande de chèvres.',
    'J\'ai un As. Vous commencez à transpirer ? C\'est mignon.'
  ],
  dealerBJ: [
    'BLACKJACK. Dans vos gueules.',
    'Blackjack du croupier. Pleurez, ça me nourrit.',
    'Blackjack ! Je vous ai défoncés sans même forcer.',
    'Et blackjack. Retournez jouer à la bataille, c\'est plus votre niveau.',
    'Blackjack, bande de nazes. La maison vous plume pas, elle vous éduque.'
  ],
  noDealerBJ: [
    'Pas de blackjack. Vous avez du bol, profitez, ça durera pas.',
    'Pas de blackjack pour moi. Respirez, bande de flippés.'
  ],
  playerBJ: [
    'Blackjack pour {name}. Même une horloge cassée donne l\'heure deux fois par jour.',
    '{name} sort un blackjack. Pur coup de cul, aucun talent là-dedans.',
    'Blackjack {name}… Putain, la chance du débutant, ça existe vraiment.',
    'Blackjack pour {name}. Savoure, c\'est la seule fois de la soirée.',
    '{name} a un blackjack. Je vais devoir parler à mon générateur aléatoire, ce traître.'
  ],
  bust: [
    '{name} saute à {total}. Quel génie. Vraiment.',
    '{total} ! {name}, t\'as appris à compter où, chez les poissons rouges ?',
    'Bust pour {name}. T\'es aussi gourmand que nul.',
    '{name} explose à {total}. Applaudissez ce chef-d\'œuvre de connerie.',
    '{total}. {name}, même un bot bourré aurait fait mieux.',
    'Et {name} se vautre à {total}. Magnifique gamelle.',
    'Bust ! {name}, c\'est pas un concours de qui va le plus haut, abruti.',
    '{name} tire encore… et crève à {total}. Prévisible comme une série Netflix.'
  ],
  twentyOne: [
    '21 pour {name}. Même toi tu pouvais pas le rater.',
    '21, {name}. Ne t\'habitue pas, champion.'
  ],
  double: [
    '{name} double ! Double la mise, double la honte.',
    '{name} double. T\'as un plan ou tu joues avec tes fesses ?',
    'Double pour {name}. On va bien rigoler.',
    '{name} double la mise. J\'adore quand les gens se tirent une balle dans le pied tous seuls.'
  ],
  split: [
    '{name} sépare. Deux mains, deux fois plus d\'occasions de te foirer.',
    'Split pour {name}. Tu crois vraiment que ça va t\'aider, pauvre âme ?',
    '{name} coupe sa main en deux comme son cerveau.'
  ],
  splitAces: [
    '{name} sépare les As. Pour une fois, une décision pas complètement débile.'
  ],
  surrender: [
    '{name} abandonne. Petite nature.',
    'Abandon de {name}. Tu fais ça aussi dans la vraie vie, non ?',
    '{name} jette l\'éponge. Va pleurer dans les jupes de quelqu\'un.',
    '{name} se couche comme une merde. Moitié de la mise rendue, aumône incluse.'
  ],
  timeout: [
    '{name} roupille. Réveille-toi, gros flan, je décide pour toi.',
    'Temps écoulé, {name}. T\'étais aux chiottes ou t\'as juste un QI de moule ?',
    '{name} répond pas. Je considère qu\'il reste, comme une plante verte.',
    '{name}, la prochaine fois je te débranche, espèce de tortue.'
  ],
  dealerReveal: [
    'Je retourne ma carte : {total}. Tremblez, minables.',
    'Carte cachée : {total}. Vous avez toujours envie de rigoler ?'
  ],
  dealerBust: [
    'Et merde. Je saute à {total}. Fermez-la, ça arrive à tout le monde.',
    'Bust du croupier, {total}. Ouais bon, profitez, bande de vautours.',
    '{total}, j\'ai sauté. Arrêtez de faire les malins, c\'est le sabot qui triche.',
    'Putain de bordel, {total}. Personne a rien vu, ok ?'
  ],
  dealerStands: [
    'Je reste à {total}. Venez me chercher si vous avez des couilles.',
    '{total} pour le croupier. Battez ça, bande de branquignols.',
    'Le croupier reste à {total}. J\'espère que vous avez mieux, sinon c\'est la boucherie.'
  ],
  dealer21: [
    '21 pour moi. Allez, pliez bagage, c\'est terminé.'
  ],
  tableWins: [
    'La table gagne. Ça vous arrive une fois par an, profitez bande de rats.',
    'Vous m\'avez eu. Je vais faire semblant que ça me touche.',
    'Ok, vous gagnez. Rangez vos sourires de crétins, la prochaine est pour moi.'
  ],
  houseWins: [
    'La maison gagne. Comme toujours, bande de losers.',
    'Rasés. Tondus. Plumés. Merci pour le pognon.',
    'Manche pour la banque. Vous jouez vraiment comme des pieds.',
    'Encore à moi. C\'est presque trop facile, c\'en est gênant.',
    'Et la maison vous colle une raclée. Encore.',
    'Vous avez perdu. Surprise : personne n\'est surpris.'
  ],
  mixed: [
    'Quelques gagnants, plein de tocards. L\'équilibre parfait.',
    'Manche partagée. Les gagnants, faites pas les fiers, vous restez des clowns.'
  ],
  streak: [
    '{name} enchaîne {n} victoires. Il triche ou les autres sont juste des merdes ?',
    '{n} d\'affilée pour {name}. Ça va, les chevilles, gros malin ?',
    '{name} est à {n} victoires de suite. Calme-toi, ça va te retomber sur la gueule.'
  ],
  broke: [
    '{name} est à sec. Ruiné, lessivé, rincé. Bravo, champion.',
    'Plus un rond pour {name}. Va vendre ton rein et reviens.',
    '{name} a tout claqué. Je veux pas dire, mais je l\'avais dit.',
    '{name} est fauché. Reviens quand t\'auras appris à jouer, ou à compter.'
  ],
  rebuy: [
    '{name} se recave de {amount}. Un pigeon qui revient, c\'est beau comme du fric gratuit.',
    'Recave pour {name}. T\'as pas encore compris la leçon ? Tant mieux pour moi.',
    '{name} remet {amount} au pot. Le mec est accro, c\'est pathétique et j\'adore.',
    '{name} se recave. La définition même de la folie, mon pote.'
  ],
  botJoin: [
    '{name} débarque. Enfin quelqu\'un avec un cerveau à cette table.',
    'Unité {name} connectée. Elle va vous humilier, bande de sacs à viande.',
    '{name} arrive. Même un grille-pain joue mieux que vous, voilà la preuve.'
  ],
  hostChange: [
    '{name} est le nouvel hôte. Que Dieu nous vienne en aide.',
    'Le pouvoir revient à {name}. On est dans la merde.'
  ],
  lobby: [
    'Pause. Allez pisser, et revenez avec du fric.',
    'Retour au salon. Profitez-en pour pleurer un bon coup.'
  ],
  sideWin: [
    '{name} touche {label} au side bet, +{amount}. Coup de cul monumental.',
    '{label} pour {name} ! {mult} pour 1. Rends l\'argent, voleur.',
    '{name} gagne {amount} sur un side bet. Pur hasard, zéro mérite.'
  ],
  sideJackpot: [
    'Nom de Dieu ! {label} pour {name}, {mult} pour 1, +{amount}. Je vais porter plainte.',
    '{label}, sérieux ? {name} rafle {amount}. Je hais ma vie de croupier.'
  ],
  // ---------------------------------------------------------- poker
  pkWaiting: [
    'Faut au moins deux joueurs, génie. Ramène un pote, ou un bot, ou ta grand-mère.',
    'Je distribue pas pour un seul gugusse. Trouve-toi un adversaire.'
  ],
  pkNewHand: [
    'Nouvelle main. {name} au bouton, blindes {sb}/{bb}. Essayez de pas tous vous coucher comme des chiffes molles.',
    'Bouton pour {name}. Blindes {sb}/{bb}. Allez, montrez-moi vos plus belles conneries.',
    'Je distribue. {name} au bouton. Que le plus gros bluffeur gagne.',
    'Main suivante. {name} au bouton, et tout le monde fait semblant de savoir jouer.'
  ],
  pkBlindsUp: [
    'Les blindes montent à {sb}/{bb}. Fini de jouer les touristes.',
    'Blindes {sb}/{bb}. Ça va saigner, les petits tapis.'
  ],
  pkFlop: [
    'Le flop : {cards}. Faites semblant d\'avoir touché, comme d\'hab.',
    'Flop {cards}. Ça sent le bluff de merde à plein nez.',
    'Flop : {cards}. Qui va encore mentir comme un arracheur de dents ?'
  ],
  pkTurn: [
    'Turn. Tableau : {cards}. Toujours rien dans la main ? Normal.',
    'Le turn : {cards}. Le premier qui fait tapis avec rien, je l\'affiche.'
  ],
  pkRiver: [
    'River : {cards}. Dernière chance de faire une connerie.',
    'La river, {cards}. Allez, mentez-moi droit dans les yeux.'
  ],
  pkShowdown: [
    'Tapis et suivi ! Montrez vos merdes, on va rigoler.',
    'Abattage. Cartes sur table, que je voie l\'étendue des dégâts.'
  ],
  pkBet: [
    '{name} mise {amount}. Il a quelque chose, ou il veut juste qu\'on le croie.',
    '{amount} pour {name}. Bluff ou pas bluff ? Avec lui c\'est toujours bluff.',
    '{name} ose miser {amount}. Mignon.'
  ],
  pkRaise: [
    '{name} relance à {amount}. Oh, le petit coq qui gonfle les plumes.',
    'Relance de {name} : {amount}. Soit il a les noix, soit il a rien. Je parie sur rien.',
    '{name} monte à {amount}. Ça pue le bluff de débutant.',
    '{name} relance à {amount}. T\'as vu un tuto YouTube ou quoi ?'
  ],
  pkAllIn: [
    'TAPIS pour {name} ! {amount} au milieu. Soit c\'est du génie, soit c\'est du suicide.',
    '{name} pousse tout, {amount} ! Les couilles en acier ou le cerveau en mousse.',
    'All-in de {name}. Je sens d\'ici l\'odeur de la panique.',
    '{name} fait tapis comme un forcené. Quelqu\'un a le numéro de son banquier ?'
  ],
  pkWin: [
    '{name} rafle {amount} avec {hand}. Même un singe aveugle aurait gagné ce coup-là.',
    '{hand} pour {name}, {amount} jetons. Les autres, retournez jouer aux petits chevaux.',
    'Pot de {amount} pour {name} avec {hand}. Les perdants, essuyez vos larmes.',
    '{name} gagne {amount}. {hand}. Les autres ont joué comme des patates.'
  ],
  pkWinFold: [
    '{name} prend {amount}. Tout le monde s\'est couché, bande de mauviettes.',
    'Personne suit, {amount} pour {name}. Une table de froussards.',
    '{name} vole {amount} sans montrer. Et vous l\'avez laissé faire, bande de pigeons.'
  ],
  pkSplit: [
    'Pot partagé entre {names}, {hand}. Deux nazes au même niveau, c\'est beau.',
    'Égalité avec {hand}. {names}, partagez-vous les miettes.'
  ],
  pkBust: [
    '{name} est éliminé. Rentre chez toi, la porte est par là.',
    '{name} n\'a plus un jeton. Au revoir, et merci d\'avoir joué comme une truffe.',
    'Éliminé : {name}. Même pas une belle mort.'
  ],
  // ---------------------------------------------------------- roulette
  rlBets: [
    'Faites vos jeux, bande de flambeurs à deux balles.',
    'Misez, misez ! La roue a faim de vos économies.',
    'Allez, placez vos jetons, et arrêtez de compter les numéros chauds, ça marche pas, crétins.',
    'Mises ouvertes. Mettez tout sur le 17, comme les tocards dans les films.'
  ],
  rlNoMore: [
    'Rien ne va plus. Et pour vos finances non plus.',
    'La bille est lancée. Croisez les doigts, ça sert à rien mais ça occupe.',
    'Rien ne va plus ! Priez la bille, elle vous déteste.'
  ],
  rlResult: [
    'Le {num}, {color}{traits}. Évidemment, personne l\'avait joué, bande de nazes.',
    '{num}, {color}{traits}. La roue vient de vous mettre une claque.',
    'La bille tombe sur le {num}. {color}{traits}. Ça pique, hein ?'
  ],
  rlZero: [
    'ZÉRO ! Hahaha. La banque ramasse tout, bande de pigeons.',
    'Le zéro, mes chéris. Dites adieu à vos chances simples.'
  ],
  rlBigWin: [
    '{name} touche le plein, +{amount} ! Rends-moi ça, sale voleur.',
    'Plein pour {name}, {amount} jetons. Profite, ça arrivera plus jamais.'
  ],
  rlNoBets: [
    'Personne mise ? Bande de radins. La roue tourne quand même.'
  ],
  // ---------------------------------------------------------- baccara
  bcBets: [
    'Joueur, Banque ou Égalité. Choisissez, c\'est pas de la physique quantique.',
    'Faites vos jeux. Misez Banque si vous avez un cerveau, Égalité si vous êtes maso.'
  ],
  bcNatural: [
    'Naturel {total} pour {side}. Fermez-la et admirez.',
    '{side} sort un {total} d\'entrée. Rangez vos espoirs.'
  ],
  bcThird: [
    'Troisième carte pour {side}. Suspense de merde.',
    '{side} tire. Croisez les doigts, ça sert à rien.'
  ],
  bcResult: [
    '{side} gagne, {p} à {b}. Ceux qui ont misé l\'inverse, retournez à la maternelle.',
    'Victoire {side}, {p} contre {b}. Les perdants, vous étiez prévenus.'
  ],
  bcTie: [
    'Égalité à {p} ! Personne l\'avait vue venir, évidemment.',
    'Égalité, {p} partout. Les mecs sur la Banque font une sale tête, j\'adore.'
  ]
};
