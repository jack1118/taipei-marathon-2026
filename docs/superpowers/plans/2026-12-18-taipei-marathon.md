# 2026 臺北馬拉松實境路線 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今天把 spike 做成可公開的靜態網站：全馬＋半馬、只用 Google 官方街景、官方大會資訊附出處，部署到 GitHub Pages。

**Architecture:** 純靜態網站，沒有 build 步驟。`lib.js` 放可測試的純函式，`courses.js` 放大會官方資料，`app.js` 負責畫面。路線和街景索引事先由 `tools/` 的腳本產生成 JSON。

**Tech Stack:** HTML/CSS/ES modules、MapLibre GL 5.x（鎖定小版本）、OpenFreeMap、Google Maps Embed API、Open-Meteo；測試用 `node --test`，資料驗證用 Python 3（只用標準函式庫），煙霧測試用 Playwright MCP。

**Spec:** `docs/2026-12-18-design.md`（含「第二意見後的修正」一節）

## Global Constraints

- 大會資料只能取自 taipeicitymarathon.com 及其競賽規程（`scratchpad/official/reg_nonblank.txt`）；每筆資料都要附 `source` URL
- 全馬：集合 06:00、起跑 06:30、限時 330 分、42.195 km；半馬：集合 06:30、起跑 07:00、限時 180 分、21.0975 km
- 官方沒寫明的位置，一律標「約 X km，以現場為準」；補給站不畫在地圖上
- 只用版權含 `Google` 的 pano，沒有就顯示「這一段沒有 Google 官方街景」
- Repo 不放原始 GPX、心率、時間戳記；commit email 用 `jack1118@users.noreply.github.com`
- Google key 寫在 `site/config.js`；限制只開 `https://jack1118.github.io/*`、`http://127.0.0.1:8790/*`（已設定）
- 頁尾標示來源：© OpenStreetMap contributors、OpenFreeMap、Open-Meteo（CC BY 4.0）、Google；並聲明「非官方網站，以大會公告為準」
- 手機直式優先：控制列固定在底部，街景高度約 45vh

## Review Focus

1. 切換組別後，殘留另一組的資料（起跑時間、關門表、街景索引）→ 全部要跟著換（Task 4 測試 `courseSwitchResetsState`）
2. 從終點按「下一步」、從起點按「上一步」→ 停在端點，不出錯（Task 2 `stepClampsAtEnds`）
3. 天氣 API 失敗或回傳裡沒有比賽當天 → 顯示「天氣暫時無法取得」，頁面其他部分照常（Task 4 `weatherFailureIsContained`）
4. 沒有 key 或 Embed 被擋（403）→ 顯示外連到 Google 地圖街景的按鈕（Task 4）
5. 窄螢幕（390×844）→ 不用捲動就看得到播放鍵和街景（Task 5 手機截圖驗收）

---

### Task 1: Repo 骨架＋路線資料＋官方檢查點驗證

**Files:**
- Create: `tools/gpx2route.py`（從 spike 的 scratchpad 版本搬過來：`gpx2route.py <gpx> <out.json> <spacing_m> <official_km>`，輸出 `[lng,lat,km,ele]`，km 已縮放成官方總長）
- Create: `tools/check_route.py`（`check_route.py <route.json> <checkpoints.json>` → 印出每個檢查點的「官方 km / 軌跡 km / 距離 m」；任一點距離 >80 m 或公里差 >0.4 km 時 exit 1）
- Create: `tools/checkpoints_full.json`、`tools/checkpoints_half.json`（官方關門點：全馬 7 個、半馬 4 個＋半馬折返，座標用 Google Maps search_places 查）
- Create: `site/data/full/route.json`、`site/data/half/route.json`
- Create: `.gitignore`（`*.gpx`、`scratch/`）

- [ ] Step 1：重跑 `gpx2route.py`，全馬用 2025 年 GPX、42.195；半馬用 2024 年 GPX、21.0975，間距 10 m
- [ ] Step 2：查出各關門點路口的座標，寫進 checkpoints JSON
- [ ] Step 3：跑 `python -I tools/check_route.py site/data/full/route.json tools/checkpoints_full.json`，預期每點都 PASS、exit 0。半馬也一樣；折返點不過，就從 half checkpoints 和頁面上拿掉折返標記，並記下原因
- [ ] Step 4：`git init`、設定 noreply email、commit

### Task 2: `site/lib.js` 純函式＋測試

**Interfaces — Produces:**
- `bearing(a:[lng,lat], b:[lng,lat]) -> number`（0–360）
- `computeHeadings(route, lookaheadM=60) -> number[]`
- `idxAtKm(route, km) -> int`（超出範圍就夾在 0 到 length-1 之間）
- `stepIdx(route, idx, dir:±1, stepM) -> int`（端點夾住）
- `panoFor(panos, km, stepM=20) -> [idx,id,date,lat,lng] | null`（往前後 ±2 格找）
- `nearbyLandmarks(p, heading, landmarks, maxM=800, n=2) -> [{t, dir, distM}]`（排除 rel 110°–250° 的地標）
- `nearestIdx(route, {lng,lat}) -> int`

- [ ] Step 1：寫 `tests/lib.test.mjs`：`bearing([0,0],[0,1])≈0`、`bearing([0,0],[1,0])≈90`；`stepClampsAtEnds`（在最後一點 `stepIdx(+1)` 會回傳最後一點；在 0 `stepIdx(-1)` 回傳 0）；`panoFor` 在 null 的格子會往鄰近格找、全是 null 時回傳 null；`nearbyLandmarks` 會排除正後方的地標
- [ ] Step 2：`node --test tests/` → FAIL
- [ ] Step 3：從 spike 的對應邏輯搬到 `site/lib.js`（ES module、不碰 DOM）
- [ ] Step 4：`node --test tests/` → 全部 PASS
- [ ] Step 5：Commit

### Task 3: `site/data/courses.js` 官方資料＋測試

**Interfaces — Produces:** `export const COURSES = { full: Course, half: Course }`。Course 的欄位：
`{ id, name, distanceKm, assemble:'HH:MM', start:'HH:MM', limitMin, baggage:{drop:{where,time}, pickup:{where,time}}, cutoffs:[{km, where, time}], aid:[{km, items:string[]}], turnaround:{km, where}|null, sources:[{label,url}] }`；另有 `export const COMMON = { pickupKit, traffic, metro, updatedAt }`

- [ ] Step 1：寫 `tests/courses.test.mjs`：full.start==='06:30'、half.start==='07:00'、full.distanceKm===42.195；cutoffs 和 aid 的 km 嚴格遞增；最後一個 cutoff 的 km === distanceKm；每個 Course 的 sources.length ≥1
- [ ] Step 2：FAIL
- [ ] Step 3：照 `reg_nonblank.txt` 和手冊 p18 逐條填入（每填一個數字，都要在規程原文裡找到對應的那行）
- [ ] Step 4：PASS；另派一個 fresh-context agent，拿 courses.js 和規程原文逐條 read-back 比對，回報格式 PASS/FAIL
- [ ] Step 5：Commit

### Task 4: 半馬街景索引＋畫面（`site/index.html`、`site/app.js`、`site/config.js`）

**Interfaces — Consumes:** Task 2 的全部函式、Task 3 的 `COURSES`/`COMMON`、`data/{full,half}/{route,pano}.json`

- [ ] Step 1：用 spike 的 metadata 流程（source=outdoor、只收版權含 Google 的照片、r25→r60）產生 `site/data/half/pano.json`，並複製全馬的 pano.json；記下覆蓋率
- [ ] Step 2：從 spike 改寫畫面：組別切換（`?c=full|half`）、header 依 course 顯示、海拔剖面標出補給（點）和關門（直線＋時間）、資訊卡（寄物、關門表、補給品項、領物、交管、捷運，每卡附出處連結）、「大會資料截至」時間戳記、天氣標取得時間、「回報這張不對」連結（`https://github.com/jack1118/taipei-marathon-2026/issues/new?title=...&body=組別/km/pano`）、沒有 key 或街景失敗時的外連按鈕、頁尾來源標示與聲明；MapLibre 鎖定 `5.x.y`
- [ ] Step 3：手機版面：≤900px 時控制列 `position:sticky; bottom:0`、`#sv{height:45vh}`、跑者視角用 `<details>` 收合
- [ ] Step 4：本機煙霧測試（Playwright）：
  - 全馬和半馬各載入一次，console 沒有 error（第三方字型 404 除外）
  - `courseSwitchResetsState`：切到半馬後，header 顯示 07:00、slider 最大值等於半馬點數
  - `weatherFailureIsContained`：攔截 open-meteo 回 500，天氣卡顯示「天氣暫時無法取得」，其他區塊照常
  - 390×844 截圖：播放鍵和街景都在第一屏
- [ ] Step 5：Commit

### Task 5: 條款查證＋上線

- [ ] Step 1：派 web-fetch 查 Google Maps Platform Terms／Street View 政策裡關於存放 pano ID 的規定。允許 → 繼續；不允許 → 改成執行時再查 metadata 的備案，並回報使用者
- [ ] Step 2：新增 `.github/workflows/pages.yml`（actions/configure-pages + upload-pages-artifact `path: site` + deploy-pages），然後 `gh repo create jack1118/taipei-marathon-2026 --public --source . --push`，再用 `gh api -X POST repos/jack1118/taipei-marathon-2026/pages -f build_type=workflow` 開啟 Pages；等 workflow 跑成功（`gh run watch`）
- [ ] Step 3：用 curl 打線上網址，預期 200；用 Playwright 開線上網址，確認 Embed 街景有載入（不是 403），手機截圖正常
- [ ] Step 4：把網址和截圖回報給使用者
