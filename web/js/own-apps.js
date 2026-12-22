// Lo que comparten las aplicaciones que se abren en su pestaña (Notebook y Pocket) con su barra superior.
import { store } from './lib.js';

/** Qué hace el buscador de la barra (y Ctrl K): lo pone la vista que esté abierta. */
export const appSearch = store({ open: null });
