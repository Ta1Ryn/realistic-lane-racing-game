# Realistic Lane Racing Game

3D-гонка по трассе с трафиком, сменой погоды и времени суток. Сделано на React + Three.js + Vite, собирается в один HTML-файл.

## Играть онлайн

https://ta1ryn.github.io/realistic-lane-racing-game/

## Локальный запуск

```bash
npm install
npm run dev
```

Сборка:

```bash
npm run build
npm run preview
```

## Управление

- A / D или стрелки — перестроение между полосами
- W / S или стрелки вверх/вниз — газ и торможение
- На телефоне — экранные кнопки

## Деплой

Игра собирается в один файл `dist/index.html` и публикуется на GitHub Pages из ветки `gh-pages`.

```bash
npm run build
# содержимое dist/ + пустой файл .nojekyll выкладывается в ветку gh-pages
```
