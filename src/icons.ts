const svg = (paths: string, size = 18, extraClass = ''): string =>
  `<svg class="svg-icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  // Brand & General UI
  tree: (size = 28) =>
    svg(
      '<path d="M12 2L7.5 8.5h2.7L6 14h3.2L5 20h14l-4.2-6H18l-4.2-5.5h2.7L12 2z"/><path d="M12 20v3"/>',
      size
    ),
  sparkles: (size = 16) =>
    svg(
      '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M5 17l.8 2.2L8 20l-2.2.8L5 23l-.8-2.2L2 20l2.2-.8L5 17z"/><path d="M19 14l.6 1.6L21.2 16l-1.6.6L19 18.2l-.6-1.6L16.8 16l1.6-.6L19 14z"/>',
      size
    ),
  volumeOn: (size = 18) =>
    svg(
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
      size
    ),
  volumeOff: (size = 18) =>
    svg(
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
      size
    ),
  help: (size = 18) =>
    svg(
      '<circle cx="12" cy="12" r="9.5"/><path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>',
      size
    ),
  cleanMode: (size = 18) =>
    svg(
      '<rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M8 20h8"/><circle cx="12" cy="11" r="2.5"/>',
      size
    ),
  camera: (size = 16) =>
    svg(
      '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
      size
    ),
  mouse: (size = 16) =>
    svg(
      '<rect x="6" y="3" width="12" height="18" rx="6"/><line x1="12" y1="7" x2="12" y2="11"/>',
      size
    ),
  close: (size = 16) =>
    svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', size),
  minus: (size = 14) => svg('<line x1="5" y1="12" x2="19" y2="12"/>', size),
  plus: (size = 14) =>
    svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', size),

  // Gestures (crisp vector silhouettes)
  fist: (size = 18) =>
    svg(
      '<path d="M7 11V8a1.5 1.5 0 0 1 3 0v3"/><path d="M10 10V7.5a1.5 1.5 0 0 1 3 0V10"/><path d="M13 10.5V8a1.5 1.5 0 0 1 3 0v3"/><path d="M16 11V9.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-2.5A5.5 5.5 0 0 1 5 14.5v-2A1.5 1.5 0 0 1 6.5 11H16z"/>',
      size
    ),
  palm: (size = 18) =>
    svg(
      '<path d="M18 11V6a1.5 1.5 0 0 0-3 0"/><path d="M15 10V4a1.5 1.5 0 0 0-3 0v6"/><path d="M12 10V5a1.5 1.5 0 0 0-3 0v7"/><path d="M9 12V7.5a1.5 1.5 0 0 0-3 0V14a6 6 0 0 0 6 6h1.5a5.5 5.5 0 0 0 5.5-5.5V11a1.5 1.5 0 0 0-3 0"/>',
      size
    ),
  wand: (size = 18) =>
    svg(
      '<path d="M14.5 4.5l5 5"/><path d="M4 20L17.5 6.5a1.4 1.4 0 0 1 2 2L6 22z"/><path d="M6 4v3M4.5 5.5h3"/><path d="M19 16v3M17.5 17.5h3"/>',
      size
    ),
  victory: (size = 18) =>
    svg(
      '<path d="M9.5 12L7.2 4.5a1.5 1.5 0 0 1 2.9-.8L12 10"/><path d="M12.5 10l1.9-6.3a1.5 1.5 0 0 1 2.9.8L15 12"/><path d="M6.5 13.5a5.5 5.5 0 0 0 11 0v-1a1.5 1.5 0 0 0-3 0v.5h-5v-.5a1.5 1.5 0 0 0-3 0v1z"/>',
      size
    ),
  thumbUp: (size = 18) =>
    svg(
      '<path d="M7 10v10"/><path d="M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a2.5 2.5 0 0 1 3 3.88z"/>',
      size
    ),
  orbitZoom: (size = 18) =>
    svg(
      '<circle cx="12" cy="12" r="3"/><path d="M3 12a9 9 0 0 1 9-9"/><path d="M21 12a9 9 0 0 1-9 9"/><polyline points="10 1 12 3 10 5"/><polyline points="14 19 12 21 14 23"/>',
      size
    ),
};
