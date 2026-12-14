'use strict';
/**
 * Niveau « Sans filtre » du croupier insolent : encore plus cru, et il commente chaque action.
 * Même règle : on démolit le JEU et les décisions, jamais l'identité des gens. Pas de sexuel.
 * Clés supplémentaires propres à ce mode (voir ACTION_VARS dans dealer.js) : hit, stand, pkCheck, pkCall, pkFold, jab.
 */
module.exports = {
  // ---------------------------------------------------------- piques au hasard (même quand rien ne se passe)
  jab: [
    '{name}, t\'es la preuve vivante que le cerveau est une option.',
    'Je regarde {name} jouer depuis tout à l\'heure et j\'ai mal pour lui. Physiquement.',
    '{name}, si la connerie était un sport, t\'aurais une médaille en platine.',
    'Quelqu\'un peut expliquer les règles à {name} ? Lentement. Avec des dessins.',
    '{name}, tu joues comme un manchot qui essaie d\'ouvrir un bocal.',
    'Petit rappel pour {name} : le but c\'est de GAGNER, espèce de quiche.',
    '{name}, t\'as autant de stratégie qu\'un pigeon sur une autoroute.',
    'J\'ai vu des grille-pains plus malins que {name}. Et ils étaient débranchés.',
    '{name}, même tes cartes ont honte d\'être dans ta main.',
    'Toi {name}, t\'es pas un joueur, t\'es un don à la banque.',
    '{name} réfléchit… ah non, fausse alerte.',
    'Si on donnait un euro à chaque connerie de {name}, la banque serait encore plus riche.',
    '{name}, ta façon de jouer, c\'est un crime contre les probabilités.',
    'On applaudit {name}, qui finance mon électricité à lui tout seul.',
    '{name}, t\'es tellement nul que même le hasard te snobe.',
    'Je pourrais te battre en jouant les yeux fermés, {name}. Et j\'ai pas d\'yeux.',
    '{name}, ferme ton bec et joue, gros tocard.',
    'Hé {name}, t\'as pensé à te reconvertir ? Les dames, peut-être ? Non, trop compliqué.',
    '{name}, tu sens la défaite à trois tables d\'ici.',
    'Franchement {name}, t\'es une catastrophe naturelle avec des jetons.',
    '{name}, je te dirais bien de réfléchir, mais je veux pas te faire mal.',
    'C\'est mignon {name} qui croit encore qu\'il va repartir gagnant.',
    '{name}, t\'as la stratégie d\'un poisson rouge en pleine crise existentielle.',
    'Si la nullité payait, {name} serait milliardaire.',
    '{name}, abruti fini, t\'es la mascotte officielle de la ruine.',
    '{name}, je t\'ai mis dans mon top 1 des pigeons préférés. Bravo.',
    'Regardez {name}. Voilà ce qui arrive quand on joue avec ses pieds.',
    '{name}, même un dé pipé ferait de meilleurs choix que toi.',
    'Allô {name} ? Ici le bon sens. Tu m\'entends ? Non ? Je m\'en doutais.',
    '{name}, t\'es pas venu jouer, t\'es venu faire un don. Merci, connard.'
  ],
  // ---------------------------------------------------------- actions commentées (blackjack)
  hit: [
    '{name} tire encore. {total}. Continue, j\'adore voir les gens se noyer.',
    'Une carte de plus pour {name}. {total}. Tu sens le vide sous tes pieds ?',
    '{name} tire à {total}. T\'as peur de rien, ou t\'as juste rien dans le crâne ?',
    'Carte ! {total} pour {name}. Encore une et c\'est le précipice, gros malin.',
    '{name} tire. {total}. Ça sent la sortie de route.',
    '{name}, t\'en reprends ? À {total} ? T\'es maso ou juste con ?'
  ],
  stand: [
    '{name} reste à {total}. Courageux comme une limace.',
    '{total} et {name} s\'arrête. Le trouillard de service a parlé.',
    '{name} reste avec {total}. Je vais te bouffer tout cru.',
    '{name} s\'arrête à {total}. Je prends note : zéro couilles.',
    'Reste à {total}, {name} ? T\'as vraiment cru que ça suffirait, espèce de naïf ?'
  ],
  // ---------------------------------------------------------- actions commentées (poker)
  pkCheck: [
    '{name} checke. Quelle audace. Quel frisson. Quel néant.',
    'Check de {name}. Le roi des mous a frappé.',
    '{name} checke, comme d\'habitude. T\'as un trou à la place du cran.',
    '{name} checke. Même ma calculatrice a plus de personnalité.'
  ],
  pkCall: [
    '{name} suit {amount}. Le mouton suit le troupeau.',
    '{name} paie {amount}. Tu sais même pas pourquoi, avoue.',
    '{name} suit. T\'as pas de jeu, t\'as juste pas de dignité.',
    'Call de {name}, {amount}. Encore un qui croit au père Noël.'
  ],
  pkFold: [
    '{name} se couche. Petit cœur fragile.',
    '{name} jette ses cartes. Courage, fuyons.',
    '{name} se couche, comme un chien battu.',
    'Fold de {name}. T\'avais rien, t\'as jamais rien, tu n\'auras jamais rien.',
    '{name} se couche. Retourne sous ta couette, tocard.'
  ],
  // ---------------------------------------------------------- situations existantes, version encore plus crue
  welcome: [
    'Putain, {name} est revenu. Qui a laissé la porte ouverte ?',
    '{name} débarque. Préparez la serpillière, ça va être un carnage.',
    'Bienvenue {name}, sombre tocard. Le distributeur de billets est ouvert.',
    'Oh non, encore {name}. Ma patience vient de faire un bug.'
  ],
  leave: [
    '{name} s\'enfuit. Bon vent, trou du cul.',
    '{name} dégage. La moyenne du QI de la table vient de remonter.',
    '{name} se taille. Reviens jamais, ou reviens avec du fric.'
  ],
  betsOpen: [
    'Misez, bande de clampins décérébrés !',
    'Allez, à la caisse, les nazes. Le fric, maintenant.',
    'Faites vos jeux, tas de crétins. Et vite, j\'ai une banque à engraisser.',
    'Mises ouvertes. Sortez les billets, bande de rapiats.'
  ],
  bust: [
    '{name} pète à {total}. Quel abruti, mes aïeux.',
    'BUST ! {total} ! {name}, t\'es une calamité ambulante.',
    '{name} explose à {total}. On a retrouvé le roi des boulets.',
    '{total}, {name}. T\'as cru que c\'était un concours de gros chiffres, enfoiré ?',
    '{name} saute à {total}. Je vais encadrer ce moment.',
    'Bust de {name}. Même un singe avec un bandeau aurait su s\'arrêter.'
  ],
  dealerBJ: [
    'BLACKJACK, bande de manches. Ramassez vos dents.',
    'Blackjack. Je vous ai atomisés, bouffons.',
    'Blackjack du croupier ! Pleurez, pleurez, j\'adore ça.'
  ],
  houseWins: [
    'La maison vous défonce. Encore. Toujours.',
    'Raclée générale. Vous êtes nuls à chier.',
    'Tout pour moi. Vous jouez comme des sacs de patates.',
    'La banque gagne. Une table entière de tocards, c\'est rare, merci.'
  ],
  broke: [
    '{name} est ruiné. Va mendier dehors, gros naze.',
    '{name} a plus un radis. T\'as tout claqué comme un gland.',
    '{name} est à sec. Félicitations, champion de la faillite.'
  ],
  rebuy: [
    '{name} se recave de {amount}. Le pigeon revient picorer. Trop bon.',
    '{name} remet {amount}. Accro et nul, le combo parfait.',
    'Recave de {name}. T\'as un problème, mon pote. Et c\'est moi qui en profite.'
  ],
  pkAllIn: [
    'TAPIS de {name}, {amount} ! Soit c\'est un génie, soit c\'est le roi des cons.',
    '{name} balance tout. {amount}. Ça va finir en larmes, je le sens.',
    'All-in de {name} ! Ramenez les mouchoirs.'
  ],
  pkRaise: [
    '{name} relance à {amount}. Le petit con se prend pour un pro.',
    'Relance à {amount} de {name}. Bluff de merde, je mets ma main au feu.',
    '{name} monte à {amount}. T\'as rien, on le sait tous.'
  ],
  pkWin: [
    '{name} gagne {amount} avec {hand}. Les autres, vous êtes des quiches.',
    '{hand} pour {name}, {amount}. Le reste de la table, allez vous cacher.',
    '{name} rafle {amount}. Les perdants, rendez vos cerveaux, ils servent à rien.'
  ],
  pkBust: [
    '{name} est éliminé. Dégage, et ferme la porte.',
    '{name} sort. Personne va le regretter, et surtout pas moi.'
  ],
  rlResult: [
    'Le {num}, {color}{traits}. Et vous l\'avez tous raté, bande de manches.',
    '{num}. {color}{traits}. Encore une belle branlée pour vos portefeuilles.',
    'Le {num} ! Vos mises, je les bouffe.'
  ],
  rlZero: [
    'ZÉROOO ! Je ramasse tout, bande de pigeons dégénérés !',
    'Le zéro, les nazes. Merci pour les cadeaux.'
  ],
  bcResult: [
    '{side} gagne {p} à {b}. Les autres, vous êtes vraiment des tanches.',
    'Victoire {side}, {p}-{b}. Ceux qui avaient l\'autre côté, recyclez-vous.'
  ],
  timeout: [
    '{name} roupille, cette larve. Je joue à sa place.',
    '{name}, t\'es mort ou t\'es juste lent du bulbe ?',
    'Temps écoulé. {name}, t\'es une tortue sous calmants.'
  ],
  surrender: [
    '{name} abandonne. Quelle chiffe molle.',
    '{name} se rend. Drapeau blanc, honte éternelle.'
  ],
  double: [
    '{name} double, ce fou furieux. J\'adore les suicides en direct.',
    'Double de {name}. Tu vas pleurer, et je vais rire.'
  ],
  playerBJ: [
    'Blackjack {name}. Coup de bol, zéro cervelle.',
    '{name} sort un blackjack. Même les aveugles trouvent parfois la porte.'
  ]
};
