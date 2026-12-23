# Porsche Club Bretagne : le jeu de karting du club

Web app statique, sans compilation. Pour l'héberger : déposer ce dossier tel quel sur n'importe quel hébergeur HTTPS.
En local : `python3 -m http.server 8431` dans ce dossier.

- `js/physics.js` : réglages du kart (constante `KART`) et physique
- `js/tracks.js` : tracé de la piste (en mètres) et trajectoire idéale, sens 0 et 1
- `js/coach.js` : couleurs de la ligne, virages, coach (analyse des derniers tours)
- `js/world.js` : décor 3D ; `js/main.js` : jeu, commandes, écrans

Si `KART` change, la trajectoire idéale doit être recalculée : `node outils/optimiser.mjs`.
