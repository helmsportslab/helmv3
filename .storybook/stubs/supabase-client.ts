import { client } from '../lib/session';
export const createClient = () => client;
export const timeoutForRequest = () => 10_000;
