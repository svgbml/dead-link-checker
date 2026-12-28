'use strict';
// Everything that differs per tool and is needed in more than one place.
const TOOL = {
  id: 'dead-link-checker',          // name of the repository; also the prefix for everything stored in the browser
  version: '1.0.0',      // the release gets the same number, with a v in front
  file: 'Dead-Link-Checker.html',      // the finished program in dist/
  connect: ['https://raw.githubusercontent.com/svgbml/dead-link-checker/results/'],  // where the workflow "Check links" puts the results
};
if (typeof module !== 'undefined') module.exports = TOOL;
