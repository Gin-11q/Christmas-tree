import { ThemePalette, TreeThemeId } from '../types';

export const TREE_THEMES: Record<TreeThemeId, ThemePalette> = {
  champagne: {
    id: 'champagne',
    label: '黑金星辉',
    swatch: '#e0bc6c',
    backgroundHex: 0x050914,
    fogHex: 0x060b18,
    foliageDark: 0x092418,
    foliageMid: 0x154b34,
    foliageTip: 0x3b7a5e,
    frostTint: 0xd9e8f5,
    ornamentPrimary: 0xe6c16d, // brushed champagne gold
    ornamentSecondary: 0xf4e3b8, // pale platinum gold
    ornamentAccent: 0xa81d2c, // deep ruby glass
    finialColor: 0xc22536,
    ribbonColor: 0xdcb460,
    fairyLightColors: [0xffe09c, 0xffc668, 0xfff3d4],
    starColor: 0xf8dc8d,
    starEmissive: 0xffc95c,
    skirtColor: 0x121928,
    keyLightHex: 0xffe4bd,
    rimLightHex: 0x7cb8ff,
    innerLightHex: 0xffae4a,
    dustPrimary: 0xf5d482,
    dustSecondary: 0xfff1c9,
    giftPalettes: [
      { box: 0x162235, lid: 0x1e2e47, ribbon: 0xe4be6c },
      { box: 0x7c1926, lid: 0x941f2e, ribbon: 0xf1d691 },
      { box: 0x133829, lid: 0x1a4a36, ribbon: 0xdfba68 },
      { box: 0xefe7d8, lid: 0xf7f1e6, ribbon: 0xc79a44 },
      { box: 0x261a2e, lid: 0x34243e, ribbon: 0xe8c87a },
      { box: 0x5c231c, lid: 0x752e25, ribbon: 0xf0d28b },
    ],
  },
  frost: {
    id: 'frost',
    label: '冬日雪松',
    swatch: '#a8d5f7',
    backgroundHex: 0x050c19,
    fogHex: 0x071122,
    foliageDark: 0x0d2830,
    foliageMid: 0x1f525c,
    foliageTip: 0x78a8b5,
    frostTint: 0xedf6ff,
    ornamentPrimary: 0xdbe8f7, // sterling silver
    ornamentSecondary: 0x8cc6f2, // glacial ice glass
    ornamentAccent: 0x3b6cb5, // sapphire glass
    finialColor: 0x6eaee8,
    ribbonColor: 0xcfe2f5,
    fairyLightColors: [0xe6f3ff, 0xb8dcff, 0xfff7e6],
    starColor: 0xeaf4ff,
    starEmissive: 0x9fd2ff,
    skirtColor: 0x18263b,
    keyLightHex: 0xe8f2ff,
    rimLightHex: 0x88d4ff,
    innerLightHex: 0x88c4ff,
    dustPrimary: 0xc7e6ff,
    dustSecondary: 0xffffff,
    giftPalettes: [
      { box: 0x1c3554, lid: 0x25446b, ribbon: 0xddeaf7 },
      { box: 0xe6eef5, lid: 0xf4f8fc, ribbon: 0x5d93c9 },
      { box: 0x234a59, lid: 0x2d5e70, ribbon: 0xd9e8f5 },
      { box: 0x182538, lid: 0x233550, ribbon: 0x9bc8f0 },
      { box: 0xcbdbe8, lid: 0xdfe9f2, ribbon: 0x3e6ca3 },
      { box: 0x283652, lid: 0x35476b, ribbon: 0xf2f7fc },
    ],
  },
  crimson: {
    id: 'crimson',
    label: '皇家绯红',
    swatch: '#c92a3e',
    backgroundHex: 0x0b0609,
    fogHex: 0x0e080b,
    foliageDark: 0x0a2614,
    foliageMid: 0x164c28,
    foliageTip: 0x326e3f,
    frostTint: 0xf2e4d5,
    ornamentPrimary: 0xc41e32, // velvet crimson
    ornamentSecondary: 0xdfb257, // antique brass
    ornamentAccent: 0x1f6e43, // emerald glass
    finialColor: 0xe0b254,
    ribbonColor: 0xb31b2c,
    fairyLightColors: [0xffd27d, 0xffa94d, 0xfff0cc],
    starColor: 0xf5ce70,
    starEmissive: 0xffb340,
    skirtColor: 0x4f0c18,
    keyLightHex: 0xffdfb8,
    rimLightHex: 0xff9d7a,
    innerLightHex: 0xff9838,
    dustPrimary: 0xffcb70,
    dustSecondary: 0xff9d7e,
    giftPalettes: [
      { box: 0x8c1423, lid: 0xa6192b, ribbon: 0xe8c168 },
      { box: 0x134529, lid: 0x195935, ribbon: 0xe8c168 },
      { box: 0xf0e5d1, lid: 0xfaf2e3, ribbon: 0xb01c2e },
      { box: 0x59121e, lid: 0x701827, ribbon: 0xf0d28b },
      { box: 0x24201c, lid: 0x332d27, ribbon: 0xdfae52 },
      { box: 0x9c2820, lid: 0xb53128, ribbon: 0xf3dca2 },
    ],
  },
};

export const THEME_LIST: ThemePalette[] = [
  TREE_THEMES.champagne,
  TREE_THEMES.frost,
  TREE_THEMES.crimson,
];
