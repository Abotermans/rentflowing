import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

type RGB = [number, number, number];
const tokens = new Map<string, string>();
postcss.parse(readFileSync(resolve("src/index.css"), "utf8")).walkRules(rule => {
  if (rule.selector === ":root") rule.walkDecls(declaration => { tokens.set(declaration.prop, declaration.value); });
  const tone = rule.selector.match(/^\.status-pill\[data-tone="(\w+)"\]$/)?.[1];
  if (tone) rule.walkDecls(declaration => { tokens.set(tone + declaration.prop, declaration.value); });
});

function rgb(token: string): RGB {
  const [hue, saturation, lightness] = tokens.get(token)!.split(/\s+/).map(value => parseFloat(value));
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map(n => { const k = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }) as RGB;
}
function luminance(color: RGB) {
  const channels = color.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: RGB, b: RGB) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

describe("light workspace semantic text", () => {
  it.each(["success", "warning", "danger", "info", "sent", "neutral"])("keeps the %s status readable in both themes", tone => {
    expect(contrast(rgb(tone + "--ink"), rgb(tone + "--fill"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["--destructive", "--success", "--warning"])("keeps %s readable on white and tinted badges", token => {
    const ink = rgb(token);
    const tinted = ink.map(value => value * 0.2 + 0.8) as RGB;
    expect(contrast(ink, [1, 1, 1])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, tinted)).toBeGreaterThanOrEqual(4.5);
  });
});
