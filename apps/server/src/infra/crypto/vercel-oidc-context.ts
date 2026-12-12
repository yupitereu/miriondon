import { AsyncLocalStorage } from 'node:async_hooks';

const oidcTokenContext = new AsyncLocalStorage<string | undefined>();

export const runWithVercelOidcToken = (token: string | undefined, next: () => void) => oidcTokenContext.run(token, next);

export const getVercelOidcToken = () => oidcTokenContext.getStore();
