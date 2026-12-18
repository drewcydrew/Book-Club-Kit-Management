// The chapter icons: the app's own line icons (src/components/icon.tsx and src/components/about/icon-paths.ts).
const line = d => `<path d="${d}"/>`
export const icons = {
  rank: line('M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1'),
  compare: line('M4 4h16a1 1 0 011 1v14a1 1 0 01-1 1H4a1 1 0 01-1-1V5a1 1 0 011-1zM3 9h18M9 4v16M15 4v16'),
  generate: line('M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'),
  clashes: line('M12 3.5L2.5 20h19L12 3.5zM12 10v4M12 17h.01'),
  kits: line('M21 8l-9-5-9 5v8l9 5 9-5V8zM3.3 7.5L12 12.5l8.7-5M12 22V12.5'),
  publish: line('M5 12.5l4.5 4.5L19 7'),
  calendar: line('M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z'),
  demo: line('M8 5l11 7-11 7z'),
  share: line('M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13'),
}
