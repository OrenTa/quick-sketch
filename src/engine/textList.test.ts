import { describe, expect, it } from 'vitest'
import { autoBullet, backspaceMarker, enterInList, indentList, renumber, textListKind, toggleList } from './textList'

const at = (text: string, start = text.length, end = start) => ({ text, start, end })

describe('text lists', () => {
  it('toggles bullets on the selected lines and back off', () => {
    const on = toggleList(at('milk\neggs', 0, 9), 'bullet')
    expect(on.text).toBe('• milk\n• eggs')
    expect(on.end).toBe(on.text.length)
    expect(toggleList({ ...on, start: 0 }, 'bullet').text).toBe('milk\neggs')
  })

  it('numbers lines and switches bullets to numbers', () => {
    expect(toggleList(at('• a\n• b', 0, 7), 'number').text).toBe('1. a\n2. b')
  })

  it('toggling a single caret line affects only that line', () => {
    expect(toggleList(at('a\nb', 3), 'bullet').text).toBe('a\n• b')
  })

  it('Enter continues the list and renumbers below', () => {
    const r = enterInList(at('1. a\n2. b', 4))!
    expect(r.text).toBe('1. a\n2. \n3. b')
    expect(r.start).toBe(8)
    expect(enterInList(at('• a'))!.text).toBe('• a\n• ')
  })

  it('Enter on an empty item ends the list (or outdents first)', () => {
    expect(enterInList(at('• a\n• '))!.text).toBe('• a\n')
    expect(enterInList(at('• a\n    • '))!.text).toBe('• a\n• ')
    expect(enterInList(at('plain'))).toBeNull()
  })

  it('Tab indents list lines and numbers restart per level', () => {
    const r = indentList(at('1. a\n2. b\n3. c', 7), 1)!
    expect(r.text).toBe('1. a\n    1. b\n2. c')
    expect(indentList(at('plain', 2), 1)).toBeNull()
    expect(indentList(at('    • x', 7), -1)!.text).toBe('• x')
  })

  it('"- " at a line start becomes a bullet', () => {
    expect(autoBullet(at('x\n- '))!.text).toBe('x\n• ')
    expect(autoBullet(at('a - '))).toBeNull()
  })

  it('Backspace after a marker removes it', () => {
    expect(backspaceMarker(at('1. a\n2. ', 8))!.text).toBe('1. a\n')
    expect(backspaceMarker(at('1. a', 4))).toBeNull()
  })

  it('renumbers and reports the list kind', () => {
    expect(renumber(at('5. a\n9. b\n\n4. c')).text).toBe('1. a\n2. b\n\n1. c')
    expect(textListKind('1. a\n2. b')).toBe('number')
    expect(textListKind('• a\nb')).toBeNull()
  })
})
