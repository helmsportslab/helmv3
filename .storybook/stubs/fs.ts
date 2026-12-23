/** The one repository file an admin page needs to draw at all. Every other file reads as missing, which each page handles. */
import graph from '../../docs/clubhouse/generated/bridge-graph.json?raw';

const missing = (path: unknown): never => {
  throw Object.assign(new Error(`ENOENT: ${String(path)} is not in Storybook`), { code: 'ENOENT' });
};
export const readFileSync = (path: unknown) => (String(path).endsWith('bridge-graph.json') ? graph : missing(path));
export const readdirSync = missing;
export const writeFileSync = () => {};
export const mkdirSync = () => {};
export const existsSync = (path: unknown) => String(path).endsWith('bridge-graph.json');
export const readFile = async (path: unknown) => readFileSync(path);
export const readdir = async (path: unknown) => missing(path);
export const open = readdir;
export default { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, readFile, readdir, open };
