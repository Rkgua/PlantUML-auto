import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { encodePlantUml, identifyPlantUml, normalizePlantUmlServer, PLANTUML_INSTRUCTION,
  plantUmlPermission, plantUmlSource } from '../apps/extension/diagrams.js';

test('recognizes PlantUML only and waits for the matching end marker', () => {
  assert.equal(identifyPlantUml('MeRmAiD', 'flowchart TD\nA --> B'), null);
  assert.equal(identifyPlantUml('', 'sequenceDiagram\nA->>B: Hello'), null);
  assert.equal(identifyPlantUml('puml', '@startmindmap\n* Root\n@enduml').ready, false);
  assert.equal(identifyPlantUml('plantuml', '@startuml\nAlice -> Bob\n  @enduml').ready, true);
  assert.deepEqual(identifyPlantUml('', '@startmindmap\n* 根节点\n@endmindmap'), {
    source: '@startmindmap\n* 根节点\n@endmindmap', ready: true, closed: true,
  });
  assert.equal(identifyPlantUml('none', '@startuml\nA -> B\n@enduml').ready, true);
  assert.equal(identifyPlantUml('mermaid', '@startuml\nA -> B\n@enduml').ready, true);
  assert.equal(identifyPlantUml('none', '@startuml\nA -> B'), null);
  assert.equal(identifyPlantUml('javascript', 'graph TD'), null);
  assert.equal(identifyPlantUml('python', '@startup\ndef greet(): pass'), null);
  assert.equal(identifyPlantUml('svg', '<svg></svg>'), null);
  assert.equal(identifyPlantUml('', 'A ------> B'), null);
});

test('normalizes a server base address and scopes the browser permission to its host', () => {
  assert.equal(normalizePlantUmlServer(' https://example.com/plantuml/ '), 'https://example.com/plantuml');
  assert.equal(normalizePlantUmlServer('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(plantUmlPermission('http://127.0.0.1:8080/plantuml'), 'http://127.0.0.1/*');
  assert.equal(normalizePlantUmlServer(' '), '');
  assert.throws(() => normalizePlantUmlServer('http://example.com'));
  assert.throws(() => normalizePlantUmlServer('https://example.com/?data=secret'));
  assert.throws(() => normalizePlantUmlServer('https://user:pass@example.com'));
});

test('round-trips Unicode through the PlantUML URL encoding', async () => {
  const source = plantUmlSource('用户 -> 服务: 查询');
  assert.equal(source, '@startuml\n用户 -> 服务: 查询\n@enduml');
  assert.equal(plantUmlSource(source), source);
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const encoded = await encodePlantUml(source);
  const compressed = Buffer.from([...encoded].map((char) => base64[alphabet.indexOf(char)]).join(''), 'base64');
  assert.equal(inflateRawSync(compressed).toString('utf8'), source);
  assert.match(PLANTUML_INSTRUCTION, /PlantUML.*@startuml.*@enduml/);
});
