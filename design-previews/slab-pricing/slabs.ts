import atlas from './assets/stone-atlas.png';
import goldIsland from '../selection-grid/assets/15.jpg';
import greenIsland from '../selection-grid/assets/16.jpg';
import travertineTable from '../selection-grid/assets/14.jpg';
import greyTable from '../selection-grid/assets/13.jpg';
import whiteBasin from '../selection-grid/assets/18.jpg';
import type { Tier } from './sheet-data';

// The local atlas supplies the square cover and the wide scan for each sample.
// Decode once so the two hundred rows share just eight sets of media.
async function loadSwatches() {
  const source = new Image();
  source.src = atlas;
  await source.decode();
  const tileWidth = source.naturalWidth / 2;
  const tileHeight = source.naturalHeight / 4;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  function frame(index: number, square: boolean) {
    const h = Math.floor(tileHeight) - 6;
    const w = square ? h : Math.floor(tileWidth) - 6;
    const x = Math.round((index % 2) * tileWidth + (tileWidth - w) / 2);
    const y = Math.round(Math.floor(index / 2) * tileHeight + (tileHeight - h) / 2);
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.95);
  }
  return Array.from({ length: 8 }, (_, i) => ({ main: frame(i, true), scan: frame(i, false) }));
}

const samples = [
  ['鱼肚金', '意大利', '斜纹', '暖白色', '意嘉石业', 'YDJ', 3200, 1680, 18, 2680, goldIsland],
  ['意大利绿', '意大利', '网纹', '墨绿色', '森屿石材', 'YDL', 3050, 1750, 20, 3260, greenIsland],
  ['云朵拉灰', '土耳其', '乱纹', '浅灰色', '云峰石业', 'YDLH', 2980, 1620, 18, 1560, greyTable],
  ['罗马洞石', '意大利', '直纹', '米黄色', '意嘉石业', 'LM', 2820, 1570, 20, 1950, travertineTable],
  ['黑白根', '广西', '斜纹', '黑色', '桂源石材', 'HBG', 2920, 1800, 18, 1280],
  ['冰川玉', '巴基斯坦', '水波纹', '浅绿色', '臻玉石业', 'BCY', 2760, 1450, 16, 3480],
  ['深啡网', '西班牙', '网纹', '深啡色', '云峰石业', 'SFW', 2880, 1600, 18, 1430],
  ['卡拉拉白', '意大利', '云纹', '灰白色', '意嘉石业', 'KLL', 3100, 1700, 20, 2280, whiteBasin],
] as const;

const blanks: Tier[] = ['b', 'a', 'b', 'c', 'd', 'e', 'g', 'j'];
// The first page shows both price sources, an empty guide and incomplete store prices.
const pending = [0, 3, 5, ...Array.from({ length: 21 }, (_, i) => 12 + i * 9)];

export async function loadSlabs() {
  const photos = await loadSwatches();
  return Array.from({ length: 200 }, (_, i) => {
    const index = i % samples.length;
    const serial = Math.floor(i / samples.length);
    const [variety, origin, texture, color, supplier, prefix, length, width, thicknessMm, cost, design] = samples[index];
    const lengthMm = length - (serial % 5) * 10;
    const widthMm = width + (serial % 3) * 10;
    const factors: Partial<Record<Tier, number | null>> = {};
    const blank = pending.indexOf(i);
    if (blank !== -1) factors[blanks[blank % blanks.length]] = null;
    if (i === 3) factors.c = null;
    if (i % 13 === 1 && factors.a === undefined) factors.a = 1.35;
    if (i % 17 === 6 && factors.d === undefined) factors.d = 1.85;
    const batch = 281 - index - Math.floor(serial / 5) * samples.length;
    const corners: [number, number][] = i % 6 === 0 ? [[60, 35], [45, 20]] : [];
    return {
      id: String(106218 - i), name: variety + '大板', created: Date.UTC(2026, 11, 24, 15) - i * 3_600_000,
      code: prefix + '-' + batch + '-' + String(18 - (serial % 5)).padStart(2, '0'),
      blockNo: 'HL-26-' + batch, supplier, variety, origin, texture, color,
      grade: i % 5 === 3 ? '一级' : '优等', toleranceMm: i % 3 === 0 ? 1 : 0.5,
      lengthMm, widthMm, thicknessMm, area: (lengthMm * widthMm / 1_000_000).toFixed(2), corners,
      cost: cost + serial * 5, factors, guideMissing: i === 5 || i === 9 || i % 23 === 11,
      main: i === 9 ? '' : photos[index].main, scan: photos[index].scan, design,
    };
  });
}
export type SlabSample = Awaited<ReturnType<typeof loadSlabs>>[number];
