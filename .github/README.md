# T3 Okcid

Version personnelle et **non officielle**, basée sur le code source de T3 Code. Elle n'est ni affiliée à T3 Tools, Inc., ni approuvée ou maintenue par eux.

- Code d'origine : [pingdotgg/t3code](https://github.com/pingdotgg/t3code), licence MIT (voir `LICENSE`).
- Interface de départ : [Melvynx/t3code-custom](https://github.com/Melvynx/t3code-custom).
- Ajouts : un bouton « New Claude session » dans la barre latérale, une version Linux séparée de l'app officielle, un thème au texte plus clair, un nom et un logo propres (`okcid/brand.mjs`, `okcid/logo`).

## Construire sous Linux (Debian, Kali)

Il faut Node.js 26.15.1 et le `.deb` officiel de la version indiquée dans `okcid/BASE`.

```bash
okcid/build-web.sh
okcid/build-linux.sh T3-Code-0.1.18-amd64.deb apps/web/dist ~/.local/opt/t3-okcid
```

Les données de l'app sont dans `~/.t3-personal`. Le thème et les réglages de départ sont dans `okcid/themes` et `okcid/settings`.
