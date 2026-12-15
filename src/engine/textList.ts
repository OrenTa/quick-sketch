/**
 * Bullet and numbered lists inside plain text (pure). Lists are just characters in the text
 * ("• item", "1. item", indented by INDENT per level), so drawing, measuring, export and saving
 * need nothing special. These helpers power the editor keys and the list buttons.
 */

export type ListKind = 'bullet' | 'number'

/** Text plus caret / selection, like a textarea's value + selectionStart/End. */
export interface TextState {
  text: string
  start: number
  end: number
}

export const BULLET = '•'
export const INDENT = '    '

const LINE = /^(\s*)(?:(•|[-*])\s|(\d+)\.\s)?/

interface LineInfo {
  indent: string
  kind: ListKind | null
  /** Length of indent + marker (where the item's own text starts). */
  prefixLen: number
  num: number
}

export function lineInfo(line: string): LineInfo {
  const m = LINE.exec(line)!
  const indent = m[1]
  if (m[2]) return { indent, kind: 'bullet', prefixLen: m[0].length, num: 0 }
  if (m[3]) return { indent, kind: 'number', prefixLen: m[0].length, num: Number(m[3]) }
  return { indent, kind: null, prefixLen: indent.length, num: 0 }
}

function marker(kind: ListKind, num: number): string {
  return kind === 'bullet' ? `${BULLET} ` : `${num}. `
}

/** Index of the first character of each line. */
function lineStarts(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return starts
}

/** First and last line touched by [start, end]. */
function lineRange(text: string, start: number, end: number): [number, number] {
  const starts = lineStarts(text)
  const lineAt = (pos: number) => {
    let i = 0
    while (i + 1 < starts.length && starts[i + 1] <= pos) i++
    return i
  }
  return [lineAt(start), lineAt(Math.max(start, end))]
}

/**
 * Rewrite whole lines and keep the caret / selection on the same characters:
 * `edit(line, i)` returns the new line plus how its prefix changed (old and new prefix length),
 * positions inside the prefix move to the end of the new prefix.
 */
function mapLines(
  s: TextState,
  edit: (line: string, index: number) => { line: string; oldPrefix: number; newPrefix: number } | null,
): TextState {
  const lines = s.text.split('\n')
  let pos = 0
  let out = ''
  let start = s.start
  let end = s.end
  const shift = (p: number, lineStart: number, oldPrefix: number, newPrefix: number, oldLen: number): number => {
    if (p < lineStart) return p
    if (p > lineStart + oldLen) return p + (newPrefix - oldPrefix)
    const inLine = p - lineStart
    return lineStart + (inLine <= oldPrefix ? newPrefix : inLine - oldPrefix + newPrefix)
  }
  const results: { from: number; oldPrefix: number; newPrefix: number; oldLen: number }[] = []
  lines.forEach((line, i) => {
    const r = edit(line, i)
    if (r) results.push({ from: pos, oldPrefix: r.oldPrefix, newPrefix: r.newPrefix, oldLen: line.length })
    out += (i ? '\n' : '') + (r ? r.line : line)
    pos += line.length + 1
  })
  // Apply shifts from the last changed line backwards so earlier positions stay valid.
  for (let k = results.length - 1; k >= 0; k--) {
    const r = results[k]
    start = shift(start, r.from, r.oldPrefix, r.newPrefix, r.oldLen)
    end = shift(end, r.from, r.oldPrefix, r.newPrefix, r.oldLen)
  }
  return { text: out, start, end }
}

/** Renumber every run of numbered lines (per indent level) as 1, 2, 3… */
export function renumber(s: TextState): TextState {
  const counters = new Map<string, number>()
  return mapLines(s, (line) => {
    const info = lineInfo(line)
    if (info.kind !== 'number') {
      // A line at a shallower (or the same) level ends deeper numbered runs.
      for (const key of [...counters.keys()]) if (key.length >= info.indent.length) counters.delete(key)
      return null
    }
    for (const key of [...counters.keys()]) if (key.length > info.indent.length) counters.delete(key)
    const n = (counters.get(info.indent) ?? 0) + 1
    counters.set(info.indent, n)
    if (n === info.num && line.startsWith(`${info.indent}${n}. `)) return null
    const prefix = info.indent + marker('number', n)
    return { line: prefix + line.slice(info.prefixLen), oldPrefix: info.prefixLen, newPrefix: prefix.length }
  })
}

/**
 * The list button / ⌘⇧8 / ⌘⇧7: when every non-empty selected line already is that kind of list,
 * remove the markers; otherwise turn the lines into that kind (keeping their indent).
 */
export function toggleList(s: TextState, kind: ListKind): TextState {
  const [first, last] = lineRange(s.text, s.start, s.end)
  const lines = s.text.split('\n')
  const picked = lines.slice(first, last + 1)
  const nonEmpty = picked.filter((l) => l.trim())
  const allKind = nonEmpty.length > 0 && nonEmpty.every((l) => lineInfo(l).kind === kind)
  const single = first === last
  const next = mapLines(s, (line, i) => {
    if (i < first || i > last) return null
    // Blank lines inside a multi-line selection stay blank; a single empty line becomes an item.
    if (!line.trim() && !single) return null
    const info = lineInfo(line)
    const prefix = info.indent + (allKind ? '' : marker(kind, 1))
    return { line: prefix + line.slice(info.prefixLen), oldPrefix: info.prefixLen, newPrefix: prefix.length }
  })
  return renumber(next)
}

/** Enter on a list line: continue the list, or end it when the item is empty. Null = not a list line. */
export function enterInList(s: TextState): TextState | null {
  const lineStart = s.text.lastIndexOf('\n', s.start - 1) + 1
  const nl = s.text.indexOf('\n', s.start)
  const lineEnd = nl === -1 ? s.text.length : nl
  const line = s.text.slice(lineStart, lineEnd)
  const info = lineInfo(line)
  if (!info.kind || s.start - lineStart < info.prefixLen) return null
  if (!line.slice(info.prefixLen).trim() && s.start === s.end) {
    // Empty item: outdent one level, or leave the list.
    if (info.indent) return outdentEmpty(s, lineStart, info)
    const text = s.text.slice(0, lineStart) + s.text.slice(lineStart + info.prefixLen)
    return renumber({ text, start: lineStart, end: lineStart })
  }
  const insert = '\n' + info.indent + marker(info.kind, info.num + 1)
  const text = s.text.slice(0, s.start) + insert + s.text.slice(s.end)
  const caret = s.start + insert.length
  return renumber({ text, start: caret, end: caret })
}

function outdentEmpty(s: TextState, lineStart: number, info: LineInfo): TextState {
  return indentLines({ ...s, start: lineStart + info.prefixLen, end: lineStart + info.prefixLen }, -1)
}

/** Tab / ⇧Tab on list lines: indent or outdent them one level. Null = no list line selected. */
export function indentList(s: TextState, dir: 1 | -1): TextState | null {
  const [first, last] = lineRange(s.text, s.start, s.end)
  const lines = s.text.split('\n').slice(first, last + 1)
  if (!lines.some((l) => lineInfo(l).kind)) return null
  return indentLines(s, dir)
}

function indentLines(s: TextState, dir: 1 | -1): TextState {
  const [first, last] = lineRange(s.text, s.start, s.end)
  const next = mapLines(s, (line, i) => {
    if (i < first || i > last) return null
    const info = lineInfo(line)
    if (!info.kind) return null
    const indent = dir > 0 ? info.indent + INDENT : info.indent.slice(Math.min(INDENT.length, info.indent.length))
    if (indent === info.indent) return null
    const prefix = indent + marker(info.kind, 1)
    return { line: prefix + line.slice(info.prefixLen), oldPrefix: info.prefixLen, newPrefix: prefix.length }
  })
  return renumber(next)
}

/**
 * Typing a space right after "-" or "*" at the start of a line makes it a bullet ("• ").
 * Called with the state after the space was typed. Null = nothing to do.
 */
export function autoBullet(s: TextState): TextState | null {
  if (s.start !== s.end) return null
  const lineStart = s.text.lastIndexOf('\n', s.start - 1) + 1
  const before = s.text.slice(lineStart, s.start)
  const m = /^(\s*)[-*] $/.exec(before)
  if (!m) return null
  const prefix = m[1] + marker('bullet', 1)
  const text = s.text.slice(0, lineStart) + prefix + s.text.slice(s.start)
  const caret = lineStart + prefix.length
  return { text, start: caret, end: caret }
}

/** Backspace right after a list marker removes the marker. Null = not there. */
export function backspaceMarker(s: TextState): TextState | null {
  if (s.start !== s.end) return null
  const lineStart = s.text.lastIndexOf('\n', s.start - 1) + 1
  const nl = s.text.indexOf('\n', s.start)
  const line = s.text.slice(lineStart, nl === -1 ? s.text.length : nl)
  const info = lineInfo(line)
  if (!info.kind || s.start - lineStart !== info.prefixLen) return null
  const text = s.text.slice(0, lineStart + info.indent.length) + s.text.slice(lineStart + info.prefixLen)
  const caret = lineStart + info.indent.length
  return renumber({ text, start: caret, end: caret })
}

/** Which list the whole text is (for the buttons' active state on selected text items). */
export function textListKind(text: string): ListKind | null {
  const lines = text.split('\n').filter((l) => l.trim())
  if (!lines.length) return null
  const kind = lineInfo(lines[0]).kind
  return kind && lines.every((l) => lineInfo(l).kind === kind) ? kind : null
}
