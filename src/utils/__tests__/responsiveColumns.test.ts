import { describe, expect, it } from '@jest/globals';
import { getGridCardWidth, getNumColumns } from '../responsiveColumns';

describe('getNumColumns', () => {
  it('returns 1 column below 360dp', () => {
    expect(getNumColumns(0)).toBe(1);
    expect(getNumColumns(320)).toBe(1);
    expect(getNumColumns(359)).toBe(1);
  });

  it('returns 2 columns from 360dp up to 719dp', () => {
    expect(getNumColumns(360)).toBe(2);
    expect(getNumColumns(480)).toBe(2);
    expect(getNumColumns(719)).toBe(2);
  });

  it('returns 3 columns from 720dp up to 1023dp', () => {
    expect(getNumColumns(720)).toBe(3);
    expect(getNumColumns(900)).toBe(3);
    expect(getNumColumns(1023)).toBe(3);
  });

  it('returns 4 columns at 1024dp and above', () => {
    expect(getNumColumns(1024)).toBe(4);
    expect(getNumColumns(1280)).toBe(4);
    expect(getNumColumns(1440)).toBe(4);
  });
});

describe('getGridCardWidth', () => {
  it('computes single-column card width minus horizontal padding', () => {
    expect(getGridCardWidth(340, 1, 16, 12)).toBe(308);
  });

  it('computes multi-column card widths accounting for padding and gaps', () => {
    expect(getGridCardWidth(360, 2, 12, 12)).toBe(162);
    expect(getGridCardWidth(720, 3, 12, 12)).toBe(224);
    expect(getGridCardWidth(1024, 4, 12, 12)).toBe(241);
  });

  it('clamps to zero for non-positive container widths', () => {
    expect(getGridCardWidth(0, 2, 16, 12)).toBe(0);
  });
});
