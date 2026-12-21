/** Cookie that remembers whether the computer side menu is hidden to icons only. */
export const SIDENAV_COOKIE = "taskhub_sidenav";

export const isSideNavCollapsed = (value: string | undefined) => value === "collapsed";
