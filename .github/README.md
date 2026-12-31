# T3 Okcid

Version personnelle et **non officielle**, basée sur le code source de T3 Code. Elle n'est ni affiliée à T3 Tools, Inc., ni approuvée ou maintenue par eux.

- Code d'origine : [pingdotgg/t3code](https://github.com/pingdotgg/t3code), licence MIT (voir `LICENSE`).
- Interface de départ : [Melvynx/t3code-custom](https://github.com/Melvynx/t3code-custom).
- Ajouts : un bouton « New Claude session » dans la barre latérale, une version Linux séparée de l'app officielle, un thème au texte plus clair, un nom et un logo propres (`okcid/brand.mjs`, `okcid/logo`).

## Mettre à jour

```bash
okcid/update.sh
```

Le script prend la dernière version testée par Melvyn, la fusionne avec ce dépôt, construit l'app, l'essaie, puis l'installe dans `~/.local/opt/t3-okcid`. Si T3 Okcid est ouvert, ferme-le puis relance la commande depuis un autre terminal. `okcid/update.sh --rollback` remet l'app précédente.

Ne fusionne pas la branche de Melvyn avec `git merge` : il la réécrit à chaque version de T3 Code. `okcid/MELVYN` garde son dernier commit intégré, et le script part de là.

## Construire à la main sous Linux (Debian, Kali)

Il faut Node.js 26.15.1 et le `.deb` officiel de la version indiquée dans `okcid/BASE`.

```bash
okcid/build-web.sh
okcid/build-linux.sh T3-Code-0.1.18-amd64.deb apps/web/dist ~/.local/opt/t3-okcid
```

Les données de l'app sont dans `~/.t3-personal`. Le thème et les réglages de départ sont dans `okcid/themes` et `okcid/settings`.
