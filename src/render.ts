import type { EntryRenderer, Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { TokenStamp } from "./data.ts";

/** Same thresholds as Pi's footer. */
const WARNING_PERCENT = 70;
const ERROR_PERCENT = 90;

const SEPARATOR = " · ";

export function formatTokens(count: number): string {
  if (count < 1_000) return String(count);
  // Switch units at the rounding boundary so 999_950 reads 1M, not 1000k.
  const [value, unit] = count < 999_950 ? [count / 1_000, "k"] : [count / 1_000_000, "M"];
  return `${Number(value.toFixed(1))}${unit}`;
}

function approximate(tokens: number, estimated: boolean): string {
  return `${estimated ? "~" : ""}${formatTokens(tokens)}`;
}

export function formatStamp(stamp: TokenStamp, expanded: boolean, theme: Pick<Theme, "fg">): string[] {
  const dim = (text: string) => theme.fg("dim", text);
  const summary: string[] = [];

  if (stamp.context) {
    const { tokens, window, estimated } = stamp.context;
    if (tokens === null) {
      summary.push(dim(`context ?/${formatTokens(window)}`));
    } else {
      const percent = (tokens / window) * 100;
      const color = percent > ERROR_PERCENT ? "error" : percent > WARNING_PERCENT ? "warning" : "dim";
      summary.push(
        dim(`context ${approximate(tokens, estimated)}/${formatTokens(window)} `) +
          theme.fg(color, `(${percent.toFixed(1)}%)`),
      );
    }
  }
  summary.push(dim(`message ${approximate(stamp.message.tokens, stamp.message.estimated)}`));
  if (stamp.toolResults) {
    const { count, tokens } = stamp.toolResults;
    summary.push(dim(`${count} tool result${count === 1 ? "" : "s"} ~${formatTokens(tokens)}`));
  }

  const lines = [summary.join(dim(SEPARATOR))];
  if (expanded && stamp.request) {
    const { input, output, cacheRead, cacheWrite, reasoning } = stamp.request;
    lines.push(
      dim(
        [
          `input ${formatTokens(input)}`,
          `cache read ${formatTokens(cacheRead)}`,
          `cache write ${formatTokens(cacheWrite)}`,
          `output ${formatTokens(output)}${reasoning ? ` (reasoning ${formatTokens(reasoning)})` : ""}`,
        ].join(SEPARATOR),
      ),
    );
  }
  if (expanded && stamp.sessionTokens !== undefined) {
    lines.push(dim(`session total ${formatTokens(stamp.sessionTokens)}`));
  }
  return lines;
}

export const renderStamp: EntryRenderer<TokenStamp> = (entry, { expanded }, theme) => {
  const stamp = entry.data;
  if (stamp?.version !== 1) return undefined;
  return {
    render(width) {
      if (width < 1) return [];
      return formatStamp(stamp, expanded, theme)
        .flatMap((line) => wrapTextWithAnsi(line, width))
        .map((line) => " ".repeat(Math.max(0, width - visibleWidth(line))) + line);
    },
    invalidate() {},
  };
};
