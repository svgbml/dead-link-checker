'use strict';
// Invented results for the example button.
globalThis.Example = {
  format: 1, at: new Date().toISOString(),
  repos: [
    { repo: 'soil-moisture-logger', owner: 'example', branch: 'main', readmes: 2, map: 'oodooomoouo', found: [
      { file: 'README.md', line: 14, text: 'Bouwtekening', url: 'docs/Schema.png', image: true, state: 'dead', why: 'case', to: 'docs/schema.png', since: '2026-12-14' },
      { file: 'README.md', line: 38, text: 'Handleiding van de sensor', url: 'http://sensors.example/manual', image: false, state: 'moved', to: 'https://docs.sensors.example/manual/v2', since: '2026-12-21' },
      { file: 'firmware/README.md', line: 9, text: 'Datasheet', url: 'https://chips.example/sheet.pdf', image: false, state: 'unsure', why: 'refused', code: 403, since: '2026-12-21' }] },
    { repo: 'moss-atlas', owner: 'example', branch: 'main', readmes: 1, map: 'ooooooooosooddoooo', found: [
      { file: 'README.md', line: 51, text: 'Verspreidingskaart', url: 'https://mosses.example/map/1998', image: false, state: 'dead', why: 'gone', code: 404, since: '2026-12-28' },
      { file: 'README.md', line: 52, text: 'installeren', url: '#instaleren', image: false, state: 'dead', why: 'heading', since: '2026-12-07' }] },
    { repo: 'tide-clock', owner: 'example', branch: 'main', readmes: 1, map: 'ooooooo', found: [] },
    { repo: 'empty-notebook', owner: 'example', branch: 'main', readmes: 0, map: '', found: [] },
  ],
};
