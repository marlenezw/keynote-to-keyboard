// Universe palette sampled directly from GitHub Universe wallpaper assets
// (asset-generator MCP, universe-wallpaper-square-light-*)
const UNIVERSE = {
  duckYellow: '#FFD200',
  beakOrange: '#C05200',
  violet: '#583AF7',
  lilac: '#AE85FF',
  mint: '#5FED83',
  sky: '#168FFB',
  midnight: '#180E27',
  white: '#FFFFFF',
};

const THEMES = {
  'debug-duck': {
    label: 'Debug Duck',
    blurb: 'The Universe rubber duck. Yellow cap, burnt-orange legend.',
    capColor: UNIVERSE.duckYellow,
    legendColor: UNIVERSE.beakOrange,
    motif: 'duck',
  },
  ripple: {
    label: 'Ripple',
    blurb: 'Universe wave bands flowing across the cap.',
    capColor: UNIVERSE.violet,
    legendColor: UNIVERSE.mint,
    motif: 'ripple',
  },
  midnight: {
    label: 'Midnight Universe',
    blurb: 'Deep Universe midnight with a lilac constellation.',
    capColor: UNIVERSE.midnight,
    legendColor: UNIVERSE.lilac,
    motif: 'constellation',
  },
};

module.exports = { THEMES, UNIVERSE };
