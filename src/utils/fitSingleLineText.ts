const characters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

export function fitSingleLineText(text: string, width: number, measure: CanvasRenderingContext2D) {
  const truncated = measure.measureText(text).width > width;
  if (!truncated) return { text, truncated };

  let prefix = '';
  for (const { segment } of characters.segment(text)) {
    if (measure.measureText(prefix + segment + '...').width > width) break;
    prefix += segment;
  }
  return { text: prefix + '...', truncated: true };
}
