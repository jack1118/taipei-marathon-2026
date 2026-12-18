# 路線驗證紀錄（2026-12-18）

路線取自往年實跑 GPX（全馬 2025、半馬 2024），距離按比例縮放成官方總長。比對對象是 2026 年官方競賽規程的關門點和折返點。

| 組別 | 官方檢查點 | 官方 km | 軌跡 km | 位置差 | 結果 |
|---|---|---|---|---|---|
| 全馬 | 景福門圓環 | 10.0 | 10.04 | 28 m | ✓ |
| 全馬 | 折返（經貿一路內湖機廠前） | 26.82 | 26.80（軌跡掉頭 179°） | 26 m | ✓ |
| 全馬 | 基6號塔悠疏散門 | 38.6 | 38.47 | 4 m | ✓ |
| 全馬 | 終點 臺北田徑場 | 42.195 | 42.18 | 41 m | ✓ |
| 半馬 | 中山南路-凱道 | 7.1 | 7.14 | 19 m | ✓ |
| 半馬 | 折返（杭州南路過金華街口） | 5.84 | 5.82（軌跡掉頭 166°） | — | ✓（以 km 驗） |
| 半馬 | 終點 南京東路四段 | 21.0975 | 21.08 | 24 m | ✓ |

未驗（取不到精確路口座標）：全馬 14.1K 中山橋尾、20.4K 環東堤頂出口、40K 塔悠路口；半馬 11.1K 中山橋尾、17.9K 麥帥二橋匝道旁（Google 給的是橋面中心點，不是匝道旁）。

重現指令：

    python -I tools/check_route.py site/data/full/route.json tools/checkpoints_full.json
    python -I tools/check_route.py site/data/half/route.json tools/checkpoints_half.json
    python -I tools/find_uturn.py site/data/half/route.json 4 8
    python -I tools/find_uturn.py site/data/full/route.json 25 28.5
