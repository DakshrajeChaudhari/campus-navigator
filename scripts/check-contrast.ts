type Color = { name: string; value: string };
const themes: Record<string, Record<string, string>> = {
  light: {
    bg: '#f3f6fa', surface: '#ffffff', surfaceAlt: '#eaf0f6', text: '#152338', muted: '#3b4b61',
    primary: '#174a8b', danger: '#a4232c', dangerBg: '#fff0f0', success: '#17633e', successBg: '#e8f5ed',
    warning: '#704500', warningBg: '#fff4d9', onColor: '#ffffff',
  },
  dark: {
    bg: '#101722', surface: '#182331', surfaceAlt: '#223143', text: '#f2f6fc', muted: '#c0cad8',
    primary: '#8abaff', danger: '#ff8588', dangerBg: '#3c2228', success: '#75d49b', successBg: '#1c382c',
    warning: '#ffdc91', warningBg: '#40351f', onColor: '#101722',
  },
};

function luminance(color: string): number {
  const components = color.match(/[a-f\d]{2}/gi)?.map((part) => parseInt(part, 16) / 255) ?? [];
  const [r = 0, g = 0, b = 0] = components.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(foreground: string, background: string): number {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return ((values[0] ?? 0) + 0.05) / ((values[1] ?? 0) + 0.05);
}

const pairs: Array<[string, string, string, number]> = [
  ['body text', 'text', 'bg', 7], ['muted text', 'muted', 'bg', 7],
  ['muted card text', 'muted', 'surfaceAlt', 7], ['links', 'primary', 'surface', 4.5],
  ['error text', 'danger', 'dangerBg', 4.5], ['success text', 'success', 'successBg', 4.5],
  ['pending text', 'warning', 'warningBg', 4.5], ['primary button text', 'onColor', 'primary', 4.5],
  ['danger button text', 'onColor', 'danger', 4.5], ['success button text', 'onColor', 'success', 4.5],
];

let failed = false;
for (const [theme, colors] of Object.entries(themes)) {
  for (const [label, foreground, background, minimum] of pairs) {
    const score = ratio(colors[foreground] ?? '#000000', colors[background] ?? '#ffffff');
    const passed = score >= minimum;
    if (!passed) failed = true;
    process.stdout.write(`${theme} ${label}: ${score.toFixed(2)}:1 (minimum ${minimum}:1) ${passed ? 'PASS' : 'FAIL'}\n`);
  }
}
if (failed) process.exitCode = 1;
