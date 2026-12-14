/**
 * Configuration du client.
 * - Laisser SERVER_URL vide si le client est servi par le serveur Node (cas normal : Render, Railway, Fly, réseau local).
 * - Si le client est hébergé séparément (ex. Vercel), mettre l'URL du serveur de jeu :
 *     SERVER_URL: 'https://axiom21.onrender.com'
 *   et définir ALLOWED_ORIGINS=https://votre-site.vercel.app côté serveur.
 */
window.BJ_CONFIG = {
  SERVER_URL: ''
};
