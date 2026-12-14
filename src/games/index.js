'use strict';
/** Registre des jeux disponibles. */
const GAMES = {
  blackjack: () => require('./blackjack').Room,
  poker: () => require('./poker').PokerRoom,
  roulette: () => require('./roulette').RouletteRoom,
  baccarat: () => require('./baccarat').BaccaratRoom
};
module.exports = { GAMES };
