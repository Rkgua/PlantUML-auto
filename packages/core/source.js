export const MAX_SOURCE_LENGTH = 24_000;
export const MAX_PNG_BYTES = 8 * 1024 * 1024;
const PLANTUML_START = /^@start([a-z]+)\b/i;

export function identifyPlantUml(label, source) {
  const language = label.toLowerCase().trim();
  const unlabelled = ['', 'text', 'plaintext', 'plain text', 'unknown'].includes(language);
  const start = source.match(PLANTUML_START);
  const explicitPlantUml = ['plantuml', 'puml', 'uml'].includes(language);
  if (start) {
    const lastLine = source.slice(source.lastIndexOf('\n') + 1).trim().toLowerCase();
    const closed = lastLine === `@end${start[1].toLowerCase()}`;
    if (explicitPlantUml || unlabelled || closed) {
      const end = new RegExp(`^[\\t ]*@end${start[1]}\\b`, 'im');
      return { source, ready: end.test(source), closed };
    }
  }
  if (explicitPlantUml) return { source, ready: Boolean(source) };

  return null;
}

export function plantUmlSource(source) {
  return PLANTUML_START.test(source) ? source : `@startuml\n${source}\n@enduml`;
}
