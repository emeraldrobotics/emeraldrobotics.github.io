import { boot } from './boot';

/* The app is a separate chunk so the loading screen, which is tiny, can be
   drawing while the app is still downloading. */
void boot(() => import('./mount'));
