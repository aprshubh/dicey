import type { PlayerColor } from '../types.js';

export interface PlayerColorSwatch {
  main: string;
  board: string;
  dark: string;
  deep: string;
  light: string;
  highlight: string;
  tint: string;
  label: string;
}

export const COLOR_PALETTE: Record<PlayerColor, PlayerColorSwatch> = {
  red: {
    main: '#ff5c6c',
    board: '#e84354',
    dark: '#d42e40',
    deep: '#991b2b',
    light: '#ff8f9b',
    highlight: '#ffd6db',
    tint: '#ffe8eb',
    label: 'Coral Red',
  },
  green: {
    main: '#2ec971',
    board: '#22b060',
    dark: '#18964e',
    deep: '#0e6634',
    light: '#6ae69f',
    highlight: '#c9ffe0',
    tint: '#e1faec',
    label: 'Mint Green',
  },
  yellow: {
    main: '#ffc933',
    board: '#eab018',
    dark: '#d69700',
    deep: '#996800',
    light: '#ffe27d',
    highlight: '#fff6cc',
    tint: '#fff7d6',
    label: 'Sun Yellow',
  },
  blue: {
    main: '#22a7f2',
    board: '#138fde',
    dark: '#0076c7',
    deep: '#004e8a',
    light: '#66c9ff',
    highlight: '#cceeff',
    tint: '#e0f4ff',
    label: 'Sky Blue',
  },
};

export const COLOR_HEX: Record<PlayerColor, string> = {
  red: COLOR_PALETTE.red.main,
  green: COLOR_PALETTE.green.main,
  yellow: COLOR_PALETTE.yellow.main,
  blue: COLOR_PALETTE.blue.main,
};
