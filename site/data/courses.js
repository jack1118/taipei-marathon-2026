// 2026 臺北馬拉松官方資料。來源：臺北馬拉松官網正式賽競賽規程與補給站供應表。
// 每個數字都對照過原文；官方沒寫明的（補給站路名位置、醫護站公里數、起跑分區）一律不放。

const REG = { label: '正式賽競賽規程', url: 'https://www.taipeicitymarathon.com/REGULATION202612.php' };
const SUPPLY = { label: '補給站供應表', url: 'https://www.taipeicitymarathon.com/suppl-station.php' };
const MAP = { label: '正式賽路線圖', url: 'https://www.taipeicitymarathon.com/place-map.php' };

const W = ['水', '運動飲料'];
const SPONGE = [...W, '海綿'];
const FOOD = [...W, '食物（香蕉、小番茄、餅乾等）'];

export const COURSES = {
  full: {
    id: 'full', name: '全程馬拉松', distanceKm: 42.195,
    assemble: '06:00', start: '06:30', limitMin: 330,
    startPlace: '臺北市市民廣場', finishPlace: '臺北田徑場',
    baggage: {
      drop: { where: '松高路（市府路－松智路）、松高路與松智路口', time: '04:30–06:00' },
      pickup: { where: '臺北田徑場內（完賽者即於田徑場內領取寄物後再出場）', time: '08:30–12:30' },
    },
    cutoffs: [
      { km: 10, where: '凱達格蘭大道－中山南路（景福門圓環）', time: '08:03' },
      { km: 14.1, where: '中山北路－中山橋尾', time: '08:34' },
      { km: 20.4, where: '堤頂大道－環東堤頂出口', time: '09:24' },
      { km: 26.8, where: '全馬折返點', time: '10:14' },
      { km: 38.6, where: '基6號塔悠疏散門', time: '11:46' },
      { km: 40, where: '塔悠路（南京東路五段路口）', time: '11:57' },
      { km: 42.195, where: '終點－臺北田徑場', time: '12:15' },
    ],
    aid: [
      { km: 5, items: W }, { km: 7.5, items: SPONGE },
      { km: 10, items: FOOD }, { km: 12.5, items: [...SPONGE, '食物（香蕉、小番茄、郭元益造型餅乾等）'] },
      { km: 15, items: [...FOOD, '鹽糖'] }, { km: 17.5, items: SPONGE },
      { km: 20, items: [...FOOD, '鹽糖', 'Betery 能量果膠'] }, { km: 22.5, items: SPONGE },
      { km: 25, items: [...FOOD, '鹽糖'] }, { km: 27.5, items: SPONGE },
      { km: 30, items: [...FOOD, '鹽糖', 'Betery 能量果膠'] }, { km: 32.5, items: SPONGE },
      { km: 35, items: [...FOOD, '鹽糖'] }, { km: 37.5, items: SPONGE },
      { km: 40, items: [...FOOD, '鹽糖'] },
    ],
    turnaround: { where: '經貿一路原線折返', km: 26.8 },
    routeText: '市民廣場 → 仁愛路 → 中山南路 → 信義路 → 杭州南路 → 愛國東路 → 愛國西路 → 中華路一段 → 忠孝西路 → 重慶南路 → 凱達格蘭大道 → 中山南路 → 中山北路一至三段 → 中山橋 → 中山北路四段 → 北安路 → 明水路 → 樂群一路 → 堤頂大道 → 環東高架 → 經貿一路（折返）→ 港東街 → 基1號經貿疏散門 → 南湖、成美、觀山、迎風河濱公園 → 基6塔悠疏散門 → 塔悠路 → 南京東路五至四段 → 臺北田徑場',
    sources: [REG, SUPPLY, MAP],
  },
  half: {
    id: 'half', name: '半程馬拉松', distanceKm: 21.0975,
    assemble: '06:30', start: '07:00', limitMin: 180,
    startPlace: '臺北市市民廣場', finishPlace: '南京東路四段（不越過健康路口）',
    baggage: {
      drop: { where: '松智路（松高路－松壽路）、松壽路（市府路－松智路）', time: '05:00–06:30' },
      pickup: { where: '南京東路（捷運小巨蛋站2號出口－敦化北路）、敦化北路慢車道（八德路至南京東路）', time: '08:30–10:30' },
    },
    cutoffs: [
      { km: 7.1, where: '中山南路－凱達格蘭大道', time: '08:15' },
      { km: 11.1, where: '中山北路－中山橋尾', time: '08:49' },
      { km: 17.9, where: '堤頂大道－麥帥二橋匝道旁', time: '09:47' },
      { km: 21.0975, where: '終點－南京東路四段', time: '10:15' },
    ],
    aid: [
      { km: 5, items: W }, { km: 7.5, items: SPONGE },
      { km: 10, items: [...SPONGE, '食物（香蕉、小番茄、郭元益造型餅乾等）'] }, { km: 12.5, items: SPONGE },
      { km: 15, items: FOOD }, { km: 17.5, items: SPONGE }, { km: 20, items: FOOD },
    ],
    // 5.84 km：官網秩序冊「各路口管制時間表」第 22 項「杭州南路52之2號(折返點) 5.84KM」（ck_imgs 手冊 p83）
    turnaround: { where: '杭州南路52之2號（過金華街口後折返）', km: 5.84 },
    routeText: '市民廣場 → 仁愛路 → 中山南路 → 信義路 → 杭州南路（過金華街口後折返）→ 愛國東路 → 中山南路 → 中山北路一至三段 → 中山橋 → 中山北路四段 → 北安路 → 明水路 → 樂群一路 → 堤頂大道 → 南京東路六段 → 麥帥一橋 → 南京東路五至四段（終點）',
    sources: [REG, SUPPLY, MAP],
  },
};

export const COMMON = {
  updatedAt: '2026-12-18 14:30',
  pickupKit: {
    where: '花博爭豔館（臺北市中山區玉門街1號）',
    time: '12/17（四）–12/18（五）13:00–20:00；12/19（六）11:00–18:00',
    lastDay: '12/19（六）11:00–18:00',
    // 同一份規程時段的結構化版本（畫成日期方塊用）
    days: [
      { date: '2026-12-17', label: '12/17（四）', open: '13:00', close: '20:00' },
      { date: '2026-12-18', label: '12/18（五）', open: '13:00', close: '20:00' },
      { date: '2026-12-19', label: '12/19（六）', open: '11:00', close: '18:00' },
    ],
    deadline: '2026-12-19T18:00:00+08:00',
    noRaceDay: '活動當日恕不開放現場報到及領取物資',
    source: REG,
  },
  rules: [
    '超過起跑時間 15 分鐘後出發者，大會有權禁止其出發及不予計算成績',
    '未於關門時間內通過管制點，需搭乘大會收容車至終點會場',
    '衣物保管須使用大會專屬衣物保管袋，並出示號碼布',
    '補給站請自備水杯',
  ],
  links: [
    { label: '交通改道圖', url: 'https://www.taipeicitymarathon.com/traffic-ex.php' },
    { label: '各路口管制時間', url: 'https://www.taipeicitymarathon.com/intersectiontrafficcontrol.php' },
    REG, SUPPLY, MAP,
  ],
};
