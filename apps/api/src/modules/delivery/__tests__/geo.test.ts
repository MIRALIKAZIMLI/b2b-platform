// F5.2a (US-047 AC3; SF-06; V6): teslim konumu uzaklığı ve uyuşmazlık işareti (saf fonksiyonlar).
import { describe, expect, it } from 'vitest';
import { branchPoint, checkLocation, haversineMeters } from '../geo';

const BRANCH = { lat: 40.409264, lng: 49.867092 };

describe('F5.2a geo', () => {
  it('US-047-AC3 haversine: aynı nokta 0 m; meridyende 1° ≈ 111.195 m; ekvatorda 1° boylam aynı', () => {
    expect(haversineMeters(BRANCH, BRANCH)).toBe(0);
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBe(111_195);
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBe(111_195);
    // Simetrik; ~0,0028° kuzey ≈ 311 m.
    const north = { lat: BRANCH.lat + 0.0028, lng: BRANCH.lng };
    expect(haversineMeters(BRANCH, north)).toBe(haversineMeters(north, BRANCH));
    expect(haversineMeters(BRANCH, north)).toBe(311);
  });

  it('US-047-AC3 checkLocation: GPS yok → işaret, mesafe yok; şube konumu yok → işaret yok; eşik üstü işaret, eşiğe eşit değil', () => {
    expect(checkLocation(null, BRANCH, 300)).toEqual({ distanceM: null, mismatch: true });
    expect(checkLocation(null, null, 300)).toEqual({ distanceM: null, mismatch: true });
    expect(checkLocation(BRANCH, null, 300)).toEqual({ distanceM: null, mismatch: false });
    const north = { lat: BRANCH.lat + 0.0028, lng: BRANCH.lng };
    expect(checkLocation(north, BRANCH, 300)).toEqual({ distanceM: 311, mismatch: true });
    expect(checkLocation(north, BRANCH, 311)).toEqual({ distanceM: 311, mismatch: false });
    expect(checkLocation(BRANCH, BRANCH, 0)).toEqual({ distanceM: 0, mismatch: false });
  });

  it('US-047-AC3 branchPoint: eksik, sayı olmayan ya da sınır dışı konum null', () => {
    expect(branchPoint('40.409264', '49.867092')).toEqual(BRANCH);
    expect(branchPoint(null, '49.8')).toBeNull();
    expect(branchPoint('40.4', null)).toBeNull();
    expect(branchPoint('abc', '49.8')).toBeNull();
    expect(branchPoint('91', '49.8')).toBeNull();
    expect(branchPoint('40.4', '181')).toBeNull();
  });
});
