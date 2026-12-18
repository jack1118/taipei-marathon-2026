# 2026 臺北馬拉松 實境路線（非官方）

網站：https://jack1118.github.io/taipei-marathon-2026/

這個網站用 Google 官方街景，讓跑者沿著 2026 臺北馬拉松的全馬和半馬路線看一遍，同時附上大會的寄物、起跑、關門、補給資訊，以及比賽當天的天氣預報。

- 大會資訊只取自 [臺北馬拉松官網](https://www.taipeicitymarathon.com/) 的競賽規程與補給站供應表，每一筆都附出處。
- 路線取自往年的手錶實跑軌跡，已對照 2026 官方關門點，驗證結果見 [docs/route-validation.md](docs/route-validation.md)。
- 本站與臺北市政府、中華民國路跑協會無關，一切以大會公告為準。

街景有誤，或照片拍到室內？請按頁面上的「這張街景不對？回報」，或直接開 issue。

## 開發

```
python -m http.server 8790 --directory site     # http://127.0.0.1:8790/
node --test tests/*.test.mjs
python -I tools/check_route.py site/data/full/route.json tools/checkpoints_full.json
```
