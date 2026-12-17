// Type guards for the sequence element union. Kept apart from the parser so
// the modules the parser calls (views.ts, collapse.ts) can use them without
// importing it back.

import type {
  SequenceBlock,
  SequenceElement,
  SequenceNote,
  SequenceSection,
} from './parser';

export function isSequenceBlock(el: SequenceElement): el is SequenceBlock {
  return el.kind === 'block';
}

export function isSequenceSection(el: SequenceElement): el is SequenceSection {
  return el.kind === 'section';
}

export function isSequenceNote(el: SequenceElement): el is SequenceNote {
  return el.kind === 'note';
}
