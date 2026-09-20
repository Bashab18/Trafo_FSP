const path = require('path');
const L = require('./lib');
require('./part1')();    // 1–12: title, agenda, Ch.1 Problem, Ch.2 Platform
require('./part1b')();   // Ch.3 The Transformer (new)
require('./part1c')();   // Ch.4 Workflow
require('./part2')();    // Ch.5–7
require('./part3')();    // Ch.8–11
require('./part4')();    // summary, next steps, close
const out = path.resolve(__dirname, 'Transformer_FSP_Technical_Marketing_Deck.pptx');
L.pptx.writeFile({ fileName: out }).then(f => console.log('WROTE', f, '| slides:', L.state.n));
